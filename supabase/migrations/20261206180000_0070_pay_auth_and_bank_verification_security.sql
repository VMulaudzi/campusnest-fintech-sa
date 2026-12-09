UPDATE public.pay_authorizations
SET otp_code = NULL
WHERE otp_code IS NOT NULL;

ALTER TABLE public.pay_authorizations
  DROP CONSTRAINT IF EXISTS pay_authorizations_otp_code_must_be_null;
ALTER TABLE public.pay_authorizations
  ADD CONSTRAINT pay_authorizations_otp_code_must_be_null
  CHECK (otp_code IS NULL) NOT VALID;
ALTER TABLE public.pay_authorizations
  VALIDATE CONSTRAINT pay_authorizations_otp_code_must_be_null;

CREATE TABLE public.pay_authorization_otp_codes (
  authorization_id uuid PRIMARY KEY
    REFERENCES public.pay_authorizations(id) ON DELETE CASCADE,
  code_hash text NOT NULL CHECK (code_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.pay_authorization_otp_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pay_authorization_otp_codes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.pay_authorization_otp_codes TO service_role;

CREATE TABLE public.pay_authorization_attempt_limits (
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bucket text NOT NULL CHECK (length(bucket) BETWEEN 1 AND 120),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_user_id, bucket)
);
CREATE INDEX pay_authorization_attempt_limits_updated_at_idx
  ON public.pay_authorization_attempt_limits (updated_at);
ALTER TABLE public.pay_authorization_attempt_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pay_authorization_attempt_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.pay_authorization_attempt_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_pay_authorization_attempt(
  _actor_user_id uuid,
  _bucket text,
  _max_attempts integer,
  _window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  _now timestamptz := clock_timestamp();
  _attempts integer;
  _window_started_at timestamptz;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Only the trusted server may consume payment attempt limits.';
  END IF;
  IF _actor_user_id IS NULL
     OR _bucket IS NULL
     OR length(_bucket) NOT BETWEEN 1 AND 120
     OR _max_attempts NOT BETWEEN 1 AND 20
     OR _window_seconds NOT BETWEEN 60 AND 86400 THEN
    RAISE EXCEPTION 'Invalid payment attempt limit parameters.';
  END IF;

  DELETE FROM public.pay_authorization_attempt_limits
   WHERE actor_user_id = _actor_user_id
     AND updated_at < _now - interval '24 hours';

  INSERT INTO public.pay_authorization_attempt_limits (
    actor_user_id, bucket, attempts, window_started_at, updated_at
  )
  VALUES (_actor_user_id, _bucket, 0, _now, _now)
  ON CONFLICT (actor_user_id, bucket) DO NOTHING;

  SELECT attempts, window_started_at
    INTO _attempts, _window_started_at
    FROM public.pay_authorization_attempt_limits
   WHERE actor_user_id = _actor_user_id
     AND bucket = _bucket
   FOR UPDATE;

  IF _window_started_at <= _now - make_interval(secs => _window_seconds) THEN
    UPDATE public.pay_authorization_attempt_limits
       SET attempts = 1, window_started_at = _now, updated_at = _now
     WHERE actor_user_id = _actor_user_id AND bucket = _bucket;
    RETURN true;
  END IF;

  IF _attempts >= _max_attempts THEN
    RETURN false;
  END IF;

  UPDATE public.pay_authorization_attempt_limits
     SET attempts = attempts + 1, updated_at = _now
   WHERE actor_user_id = _actor_user_id AND bucket = _bucket;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_pay_authorization_attempt(uuid, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_pay_authorization_attempt(uuid, text, integer, integer)
  TO service_role;

ALTER TABLE public.pay_escrow_accounts
  ADD COLUMN IF NOT EXISTS bank_verification_reference text;
ALTER TABLE public.pay_merchants
  ADD COLUMN IF NOT EXISTS bank_verification_reference text;

CREATE OR REPLACE FUNCTION public.guard_pay_bank_verification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  _role text := coalesce(auth.role(), '');
BEGIN
  IF TG_OP = 'UPDATE' AND (
       NEW.bank_name IS DISTINCT FROM OLD.bank_name
    OR NEW.account_holder IS DISTINCT FROM OLD.account_holder
    OR NEW.account_number_last4 IS DISTINCT FROM OLD.account_number_last4
    OR NEW.branch_code IS DISTINCT FROM OLD.branch_code
    OR NEW.bank_partner_id IS DISTINCT FROM OLD.bank_partner_id
  ) THEN
    NEW.bank_status := 'pending';
    NEW.bank_verification_reference := NULL;
    NEW.bank_verified_at := NULL;
    NEW.bank_verified_by := NULL;
  END IF;

  IF NEW.bank_status = 'verified' THEN
    IF coalesce(btrim(NEW.bank_verification_reference), '') = ''
       OR NEW.bank_verified_at IS NULL
       OR NEW.bank_verified_by IS NULL THEN
      RAISE EXCEPTION 'A bank account requires independent verification evidence before it can be marked verified.';
    END IF;

    IF _role <> 'service_role'
       AND (
         TG_OP = 'INSERT'
         OR OLD.bank_status IS DISTINCT FROM NEW.bank_status
         OR OLD.bank_verification_reference IS DISTINCT FROM NEW.bank_verification_reference
         OR OLD.bank_verified_at IS DISTINCT FROM NEW.bank_verified_at
         OR OLD.bank_verified_by IS DISTINCT FROM NEW.bank_verified_by
       ) THEN
      RAISE EXCEPTION 'Only a trusted bank-verification integration may verify an account.';
    END IF;
  ELSE
    NEW.bank_verification_reference := NULL;
    NEW.bank_verified_at := NULL;
    NEW.bank_verified_by := NULL;
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_pay_bank_verification() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_pay_bank_verification() TO service_role;

DROP TRIGGER IF EXISTS guard_pay_escrow_bank_verification ON public.pay_escrow_accounts;
CREATE TRIGGER guard_pay_escrow_bank_verification
BEFORE INSERT OR UPDATE ON public.pay_escrow_accounts
FOR EACH ROW EXECUTE FUNCTION public.guard_pay_bank_verification();

DROP TRIGGER IF EXISTS guard_pay_merchant_bank_verification ON public.pay_merchants;
CREATE TRIGGER guard_pay_merchant_bank_verification
BEFORE INSERT OR UPDATE ON public.pay_merchants
FOR EACH ROW EXECUTE FUNCTION public.guard_pay_bank_verification();

CREATE OR REPLACE FUNCTION public._landlord_payout_blockers(
  _accommodation_id uuid,
  _merchant_id uuid
)
RETURNS TABLE(code text, message text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  m record;
  acc record;
  owner uuid;
  today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
  d record;
BEGIN
  IF _merchant_id IS NOT NULL THEN
    SELECT * INTO m FROM public.pay_merchants WHERE id = _merchant_id;
  ELSIF _accommodation_id IS NOT NULL THEN
    SELECT * INTO m FROM public.pay_merchants
     WHERE accommodation_id = _accommodation_id
     ORDER BY (status = 'active') DESC,
              (bank_status = 'verified' AND bank_verification_reference IS NOT NULL) DESC,
              created_at
     LIMIT 1;
  END IF;

  _accommodation_id := coalesce(_accommodation_id, m.accommodation_id);
  IF _accommodation_id IS NOT NULL THEN
    SELECT id, name, owner_user_id, accreditation_status::text AS acc_status, accreditation_expires_on
      INTO acc FROM public.accommodations WHERE id = _accommodation_id;
  END IF;

  IF m.id IS NULL THEN
    code := 'no_payee'; message := 'No registered payee (merchant) for this residence'; RETURN NEXT;
  ELSE
    IF m.status <> 'active' THEN
      code := 'payee_inactive'; message := 'The payee account is not active'; RETURN NEXT;
    END IF;
    IF coalesce(m.bank_status, 'pending') <> 'verified'
       OR coalesce(btrim(m.bank_verification_reference), '') = ''
       OR m.bank_verified_at IS NULL
       OR m.bank_verified_by IS NULL THEN
      code := 'bank_unverified';
      message := 'Landlord bank account has no independent verification evidence';
      RETURN NEXT;
    END IF;
  END IF;

  IF acc.id IS NULL AND coalesce(m.merchant_type, '') NOT IN ('accommodation', 'accommodation_provider') THEN
    RETURN;
  END IF;

  owner := coalesce(acc.owner_user_id, m.owner_user_id);
  IF owner IS NULL THEN
    code := 'no_landlord'; message := 'No landlord account is linked to this residence'; RETURN NEXT;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM public.partner_verifications pv
       WHERE pv.user_id = owner
         AND pv.partner_kind = 'accommodation_provider'
         AND pv.status = 'approved'
    ) THEN
      code := 'landlord_unverified'; message := 'Landlord verification not approved'; RETURN NEXT;
    END IF;

    FOR d IN SELECT * FROM (VALUES
      ('company_registration', 'Company registration document'),
      ('id_document', 'Director / owner ID document'),
      ('bank_confirmation', 'Bank confirmation letter')
    ) AS t(doc_type, label)
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.provider_compliance_documents c
         WHERE c.doc_type = d.doc_type
           AND c.review_status = 'approved'
           AND (c.expires_on IS NULL OR c.expires_on >= today)
           AND (c.accommodation_id IS NULL OR c.accommodation_id = _accommodation_id)
           AND (c.user_id = owner OR c.user_id IN (
             SELECT tm.member_user_id FROM public.provider_team_members tm
              WHERE tm.owner_user_id = owner
                AND tm.status = 'active'
                AND tm.member_user_id IS NOT NULL
           ))
      ) THEN
        code := 'doc_' || d.doc_type;
        message := d.label || ' not approved (or expired)';
        RETURN NEXT;
      END IF;
    END LOOP;
  END IF;

  IF acc.id IS NOT NULL THEN
    IF acc.acc_status IS DISTINCT FROM 'accredited' THEN
      code := 'residence_not_accredited'; message := 'Residence is not accredited'; RETURN NEXT;
    ELSIF acc.accreditation_expires_on IS NOT NULL AND acc.accreditation_expires_on < today THEN
      code := 'accreditation_expired'; message := 'Residence accreditation has expired'; RETURN NEXT;
    END IF;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public._landlord_payout_blockers(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._landlord_payout_blockers(uuid, uuid)
  TO service_role;
