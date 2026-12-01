
CREATE TABLE public.platform_pricing (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  label text not null,
  description text,
  amount_cents integer not null default 0,
  currency text not null default 'ZAR',
  reseller_rate numeric not null default 0.5,
  tax_rate numeric not null default 0.15,
  tax_inclusive boolean not null default true,
  billing_interval text not null default 'once',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

GRANT SELECT ON public.platform_pricing TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.platform_pricing TO authenticated;
GRANT ALL ON public.platform_pricing TO service_role;
ALTER TABLE public.platform_pricing ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users can read pricing"
ON public.platform_pricing FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins manage pricing"
ON public.platform_pricing FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'));

CREATE TRIGGER platform_pricing_set_updated_at
BEFORE UPDATE ON public.platform_pricing
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.platform_pricing (key, label, description, amount_cents, reseller_rate, billing_interval)
VALUES
  ('building_monthly', 'Building subscription', 'Platform access per building, per month.', 70000, 0.4, 'month'),
  ('placement_once', 'Student placement fee', 'Once-off fee per student placed through Grow-Link.', 20000, 0.5, 'once'),
  ('self_assessment', 'Self-accreditation assessment', 'Provider self-assessment and readiness score.', 50000, 0.5, 'once');

CREATE OR REPLACE FUNCTION public.pricing_amount(_key text)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT amount_cents FROM public.platform_pricing WHERE key = _key AND active LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.reseller_rate(_kind text)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT p.reseller_rate FROM public.platform_pricing p
      WHERE p.key = CASE _kind
        WHEN 'self_assessment' THEN 'self_assessment'
        WHEN 'placement' THEN 'placement_once'
        WHEN 'subscription' THEN 'building_monthly'
        ELSE _kind END
      AND p.active LIMIT 1),
    CASE _kind WHEN 'subscription' THEN 0.4 ELSE 0.5 END
  );
$$;

CREATE TABLE public.reseller_payout_batches (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  period_start date not null,
  period_end date not null,
  status text not null default 'pending' check (status in ('pending','processed','failed')),
  total_cents integer not null default 0,
  entry_count integer not null default 0,
  currency text not null default 'ZAR',
  failure_reason text,
  processed_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.reseller_payout_batches TO authenticated;
GRANT ALL ON public.reseller_payout_batches TO service_role;
ALTER TABLE public.reseller_payout_batches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage payout batches"
ON public.reseller_payout_batches FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'));

CREATE TRIGGER reseller_payout_batches_set_updated_at
BEFORE UPDATE ON public.reseller_payout_batches
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.reseller_commissions
  ADD COLUMN eligible_at timestamptz,
  ADD COLUMN payout_batch_id uuid REFERENCES public.reseller_payout_batches(id) ON DELETE SET NULL;

CREATE POLICY "Resellers read their own payout batches"
ON public.reseller_payout_batches FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.reseller_commissions c
  WHERE c.payout_batch_id = reseller_payout_batches.id
    AND c.reseller_id = public.current_reseller_id()
));

CREATE OR REPLACE FUNCTION public.tg_commission_eligible_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.eligible_at IS NULL THEN
    NEW.eligible_at := date_trunc('month', COALESCE(NEW.created_at, now())) + interval '1 month' + interval '6 days';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER reseller_commissions_eligible_at
BEFORE INSERT ON public.reseller_commissions
FOR EACH ROW EXECUTE FUNCTION public.tg_commission_eligible_at();

UPDATE public.reseller_commissions
SET eligible_at = date_trunc('month', created_at) + interval '1 month' + interval '6 days'
WHERE eligible_at IS NULL;

CREATE INDEX idx_reseller_commissions_batch ON public.reseller_commissions(payout_batch_id);
CREATE INDEX idx_reseller_commissions_eligible ON public.reseller_commissions(eligible_at);
