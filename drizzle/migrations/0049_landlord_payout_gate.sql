
CREATE OR REPLACE FUNCTION public._landlord_payout_blockers(_accommodation_id uuid, _merchant_id uuid)
RETURNS TABLE(code text, message text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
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
     ORDER BY (status = 'active') DESC, (bank_status = 'verified') DESC, created_at
     LIMIT 1;
  END IF;

  _accommodation_id := coalesce(_accommodation_id, m.accommodation_id);
  IF _accommodation_id IS NOT NULL THEN
    SELECT id, name, owner_user_id, accreditation_status::text AS acc_status, accreditation_expires_on
      INTO acc FROM public.accommodations WHERE id = _accommodation_id;
  END IF;

  -- Payee and bank account (every merchant).
  IF m.id IS NULL THEN
    code := 'no_payee'; message := 'No registered payee (merchant) for this residence'; RETURN NEXT;
  ELSE
    IF m.status <> 'active' THEN
      code := 'payee_inactive'; message := 'The payee account is not active'; RETURN NEXT;
    END IF;
    IF coalesce(m.bank_status, 'pending') <> 'verified' THEN
      code := 'bank_unverified'; message := 'Landlord bank account not verified by Grow-Link finance'; RETURN NEXT;
    END IF;
  END IF;

  -- Landlord checks apply to accommodation payees (or any payment tied to a residence).
  IF acc.id IS NULL AND coalesce(m.merchant_type, '') NOT IN ('accommodation', 'accommodation_provider') THEN
    RETURN;
  END IF;

  owner := coalesce(acc.owner_user_id, m.owner_user_id);
  IF owner IS NULL THEN
    code := 'no_landlord'; message := 'No landlord account is linked to this residence'; RETURN NEXT;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.partner_verifications pv
                    WHERE pv.user_id = owner AND pv.partner_kind = 'accommodation_provider' AND pv.status = 'approved') THEN
      code := 'landlord_unverified'; message := 'Landlord verification not approved'; RETURN NEXT;
    END IF;

    FOR d IN SELECT * FROM (VALUES
        ('company_registration', 'Company registration document'),
        ('id_document', 'Director / owner ID document'),
        ('bank_confirmation', 'Bank confirmation letter')) AS t(doc_type, label)
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.provider_compliance_documents c
         WHERE c.doc_type = d.doc_type
           AND c.review_status = 'approved'
           AND (c.expires_on IS NULL OR c.expires_on >= today)
           AND (c.accommodation_id IS NULL OR c.accommodation_id = _accommodation_id)
           AND (c.user_id = owner OR c.user_id IN (
                 SELECT tm.member_user_id FROM public.provider_team_members tm
                  WHERE tm.owner_user_id = owner AND tm.status = 'active' AND tm.member_user_id IS NOT NULL))
      ) THEN
        code := 'doc_' || d.doc_type; message := d.label || ' not approved (or expired)'; RETURN NEXT;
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
END $$;

REVOKE ALL ON FUNCTION public._landlord_payout_blockers(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._landlord_payout_blockers(uuid, uuid) TO service_role;

-- Readable by the payments office and by the landlord (and their active team) for their own residence.
CREATE OR REPLACE FUNCTION public.landlord_payout_blockers(_accommodation_id uuid, _merchant_id uuid DEFAULT NULL)
RETURNS TABLE(code text, message text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  owner uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT coalesce(a.owner_user_id, m.owner_user_id) INTO owner
    FROM (SELECT 1) x
    LEFT JOIN public.accommodations a ON a.id = _accommodation_id
    LEFT JOIN public.pay_merchants m ON m.id = _merchant_id;
  IF NOT (public.is_pay_operator()
          OR (owner IS NOT NULL AND owner = auth.uid())
          OR (owner IS NOT NULL AND EXISTS (SELECT 1 FROM public.provider_team_members tm
                WHERE tm.owner_user_id = owner AND tm.member_user_id = auth.uid() AND tm.status = 'active'))) THEN
    RAISE EXCEPTION 'Not allowed to view this landlord''s payout readiness';
  END IF;
  RETURN QUERY SELECT * FROM public._landlord_payout_blockers(_accommodation_id, _merchant_id);
END $$;

REVOKE ALL ON FUNCTION public.landlord_payout_blockers(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.landlord_payout_blockers(uuid, uuid) TO authenticated, service_role;

-- Backstop: no path can mark a landlord payment released while the landlord is not ready.
CREATE OR REPLACE FUNCTION public.tg_pay_release_landlord_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  reasons text;
BEGIN
  IF NEW.status = 'released'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'released')
     AND (NEW.accommodation_id IS NOT NULL OR NEW.merchant_id IS NOT NULL) THEN
    SELECT string_agg(b.message, '; ') INTO reasons
      FROM public._landlord_payout_blockers(NEW.accommodation_id, NEW.merchant_id) b;
    IF reasons IS NOT NULL THEN
      RAISE EXCEPTION 'Payment held: the landlord is not ready to be paid — %', reasons
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.tg_pay_release_landlord_gate() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_pay_release_landlord_gate ON public.pay_authorizations;
CREATE TRIGGER trg_pay_release_landlord_gate
  BEFORE INSERT OR UPDATE OF status ON public.pay_authorizations
  FOR EACH ROW EXECUTE FUNCTION public.tg_pay_release_landlord_gate();
