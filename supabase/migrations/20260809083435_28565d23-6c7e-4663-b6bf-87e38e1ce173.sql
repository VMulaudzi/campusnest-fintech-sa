-- 1. Widen the commission record ------------------------------------------
ALTER TABLE public.reseller_commissions
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'placement',
  ADD COLUMN IF NOT EXISTS provider_application_id uuid REFERENCES public.provider_applications(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS note text;

ALTER TABLE public.reseller_commissions
  DROP CONSTRAINT IF EXISTS reseller_commissions_kind_check;
ALTER TABLE public.reseller_commissions
  ADD CONSTRAINT reseller_commissions_kind_check
  CHECK (kind IN ('placement', 'provider_conversion', 'bonus', 'adjustment'));

CREATE UNIQUE INDEX IF NOT EXISTS reseller_commissions_conversion_unique
  ON public.reseller_commissions (provider_application_id)
  WHERE kind = 'provider_conversion';

-- 2. Payout status history --------------------------------------------------
CREATE TABLE public.reseller_commission_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commission_id uuid NOT NULL REFERENCES public.reseller_commissions(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  note text,
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_reseller_commission_events_commission
  ON public.reseller_commission_events (commission_id, created_at);

GRANT SELECT ON public.reseller_commission_events TO authenticated;
GRANT ALL ON public.reseller_commission_events TO service_role;

ALTER TABLE public.reseller_commission_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "commission events view own" ON public.reseller_commission_events
  FOR SELECT TO authenticated
  USING (
    public.is_portfolio_admin()
    OR EXISTS (
      SELECT 1 FROM public.reseller_commissions c
      WHERE c.id = reseller_commission_events.commission_id
        AND c.reseller_id = public.current_reseller_id()
    )
  );

CREATE POLICY "commission events admin write" ON public.reseller_commission_events
  FOR INSERT TO authenticated
  WITH CHECK (public.is_portfolio_admin());

-- 3. Log every status change automatically ---------------------------------
CREATE OR REPLACE FUNCTION public.tg_reseller_commission_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.reseller_commission_events (commission_id, from_status, to_status, note, actor_id)
    VALUES (NEW.id, NULL, NEW.status,
            CASE WHEN NEW.kind = 'provider_conversion'
                 THEN 'Provider conversion reward credited'
                 ELSE 'Commission credited' END,
            auth.uid());
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.reseller_commission_events (commission_id, from_status, to_status, note, actor_id)
    VALUES (NEW.id, OLD.status, NEW.status, NEW.note, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER reseller_commissions_history
AFTER INSERT OR UPDATE ON public.reseller_commissions
FOR EACH ROW EXECUTE FUNCTION public.tg_reseller_commission_history();

-- 4. Credit the reseller when a referred provider application converts ------
CREATE OR REPLACE FUNCTION public.tg_provider_application_commission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ref record;
  v_rate numeric;
  v_gross int := 50000; -- R500 provider sign-up value
BEGIN
  SELECT r.id AS referral_id, r.reseller_id, s.commission_rate INTO ref
  FROM public.reseller_referrals r
  JOIN public.resellers s ON s.id = r.reseller_id
  WHERE s.status = 'active'
    AND (
      r.provider_application_id = NEW.id
      OR (NEW.accommodation_id IS NOT NULL AND r.accommodation_id = NEW.accommodation_id)
    )
  LIMIT 1;

  IF ref.reseller_id IS NULL THEN RETURN NEW; END IF;

  IF NEW.status IN ('approved', 'onboarded') AND COALESCE(OLD.status, '') NOT IN ('approved', 'onboarded') THEN
    v_rate := COALESCE(ref.commission_rate, 0.5);

    INSERT INTO public.reseller_commissions (
      reseller_id, referral_id, accommodation_id, provider_application_id,
      gross_cents, rate, amount_cents, currency, status, kind, note
    ) VALUES (
      ref.reseller_id, ref.referral_id, NEW.accommodation_id, NEW.id,
      v_gross, v_rate, ROUND(v_gross * v_rate)::int, 'ZAR', 'payable',
      'provider_conversion',
      'Provider sign-up converted: ' || COALESCE(NEW.company_name, 'provider')
    )
    ON CONFLICT DO NOTHING;

    UPDATE public.reseller_referrals
       SET status = 'active',
           accommodation_id = COALESCE(accommodation_id, NEW.accommodation_id),
           provider_application_id = COALESCE(provider_application_id, NEW.id)
     WHERE id = ref.referral_id;

  ELSIF NEW.status = 'rejected' AND COALESCE(OLD.status, '') <> 'rejected' THEN
    UPDATE public.reseller_commissions
       SET status = 'cancelled', note = 'Provider application rejected'
     WHERE provider_application_id = NEW.id
       AND kind = 'provider_conversion'
       AND status <> 'paid';

    UPDATE public.reseller_referrals SET status = 'rejected' WHERE id = ref.referral_id;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER provider_applications_reseller_commission
AFTER INSERT OR UPDATE OF status ON public.provider_applications
FOR EACH ROW EXECUTE FUNCTION public.tg_provider_application_commission();

-- 5. Reseller-facing ledger report -----------------------------------------
CREATE OR REPLACE FUNCTION public.reseller_ledger()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reseller uuid;
  v_entries jsonb;
  v_totals jsonb;
BEGIN
  v_reseller := public.current_reseller_id();
  IF v_reseller IS NULL THEN
    RAISE EXCEPTION 'Your account is not set up as an active reseller.';
  END IF;

  SELECT coalesce(jsonb_agg(e ORDER BY e.created_at DESC), '[]'::jsonb) INTO v_entries
  FROM (
    SELECT c.created_at,
           jsonb_build_object(
             'id', c.id,
             'kind', c.kind,
             'status', c.status,
             'amount_cents', c.amount_cents,
             'gross_cents', c.gross_cents,
             'rate', c.rate,
             'currency', c.currency,
             'note', c.note,
             'created_at', c.created_at,
             'paid_at', c.paid_at,
             'company', COALESCE(pa.company_name, rr.company_name, a.name),
             'student', st.full_name,
             'history', (
               SELECT coalesce(jsonb_agg(jsonb_build_object(
                        'to_status', ev.to_status,
                        'from_status', ev.from_status,
                        'note', ev.note,
                        'created_at', ev.created_at
                      ) ORDER BY ev.created_at), '[]'::jsonb)
               FROM public.reseller_commission_events ev
               WHERE ev.commission_id = c.id
             )
           ) AS e
    FROM public.reseller_commissions c
    LEFT JOIN public.provider_applications pa ON pa.id = c.provider_application_id
    LEFT JOIN public.reseller_referrals rr ON rr.id = c.referral_id
    LEFT JOIN public.accommodations a ON a.id = c.accommodation_id
    LEFT JOIN public.students st ON st.id = c.student_id
    WHERE c.reseller_id = v_reseller
  ) s;

  SELECT jsonb_build_object(
           'pending', coalesce(sum(amount_cents) FILTER (WHERE status = 'pending'), 0),
           'payable', coalesce(sum(amount_cents) FILTER (WHERE status = 'payable'), 0),
           'paid', coalesce(sum(amount_cents) FILTER (WHERE status = 'paid'), 0),
           'cancelled', coalesce(sum(amount_cents) FILTER (WHERE status = 'cancelled'), 0),
           'conversions', count(*) FILTER (WHERE kind = 'provider_conversion' AND status <> 'cancelled'),
           'placements', count(*) FILTER (WHERE kind = 'placement' AND status <> 'cancelled')
         ) INTO v_totals
  FROM public.reseller_commissions WHERE reseller_id = v_reseller;

  RETURN jsonb_build_object('entries', v_entries, 'totals', v_totals);
END;
$$;

REVOKE ALL ON FUNCTION public.reseller_ledger() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reseller_ledger() TO authenticated;