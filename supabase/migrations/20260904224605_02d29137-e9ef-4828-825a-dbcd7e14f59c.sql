-- 1. Billing mode per institution
DO $$ BEGIN
  CREATE TYPE public.billing_mode AS ENUM ('provider_subscription', 'university_managed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.universities
  ADD COLUMN IF NOT EXISTS billing_mode public.billing_mode NOT NULL DEFAULT 'provider_subscription',
  ADD COLUMN IF NOT EXISTS management_fee_percent numeric NOT NULL DEFAULT 3;

ALTER TABLE public.funders
  ADD COLUMN IF NOT EXISTS management_fee_percent numeric NOT NULL DEFAULT 2.5;

-- 2. Fees are only charged Feb–Nov (10 months a year)
CREATE OR REPLACE FUNCTION public.is_billing_month(_d date DEFAULT current_date)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT EXTRACT(MONTH FROM _d) BETWEEN 2 AND 11
$$;

REVOKE EXECUTE ON FUNCTION public.is_billing_month(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_billing_month(date) TO authenticated, service_role;

-- 3. Provider monthly payment plans
CREATE TABLE IF NOT EXISTS public.provider_payment_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL DEFAULT auth.uid(),
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE CASCADE,
  total_amount_cents integer NOT NULL DEFAULT 0,
  monthly_amount_cents integer NOT NULL DEFAULT 0,
  months integer NOT NULL DEFAULT 10,
  start_month date NOT NULL DEFAULT date_trunc('month', current_date)::date,
  status text NOT NULL DEFAULT 'active',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_payment_plans TO authenticated;
GRANT ALL ON public.provider_payment_plans TO service_role;

ALTER TABLE public.provider_payment_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Providers manage their own payment plans" ON public.provider_payment_plans;
CREATE POLICY "Providers manage their own payment plans"
  ON public.provider_payment_plans FOR ALL TO authenticated
  USING (owner_user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'finance_officer'))
  WITH CHECK (owner_user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'finance_officer'));

DROP TRIGGER IF EXISTS tg_provider_payment_plans_updated ON public.provider_payment_plans;
CREATE TRIGGER tg_provider_payment_plans_updated
  BEFORE UPDATE ON public.provider_payment_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Management fee overview for the billing portal
CREATE OR REPLACE FUNCTION public.management_fee_overview()
RETURNS TABLE (
  party_type text,
  party_id uuid,
  party_name text,
  funds_managed numeric,
  fee_percent numeric,
  fee_amount numeric,
  billing_mode text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 'funder'::text,
         f.id,
         f.name,
         COALESCE(SUM(b.total_amount), 0),
         f.management_fee_percent,
         ROUND(COALESCE(SUM(b.total_amount), 0) * f.management_fee_percent / 100, 2),
         'funder_managed'::text
    FROM public.funders f
    LEFT JOIN public.bursaries b ON b.funder_id = f.id
   WHERE public.has_role(auth.uid(), 'super_admin')
      OR public.has_role(auth.uid(), 'finance_officer')
      OR f.owner_user_id = auth.uid()
   GROUP BY f.id, f.name, f.management_fee_percent

  UNION ALL

  SELECT 'university'::text,
         u.id,
         u.name,
         COALESCE(SUM(b.total_amount), 0),
         u.management_fee_percent,
         CASE WHEN u.billing_mode = 'university_managed'
              THEN ROUND(COALESCE(SUM(b.total_amount), 0) * u.management_fee_percent / 100, 2)
              ELSE 0 END,
         u.billing_mode::text
    FROM public.universities u
    LEFT JOIN public.campuses c ON c.university_id = u.id
    LEFT JOIN public.students s ON s.campus_id = c.id
    LEFT JOIN public.bursaries b ON b.student_id = s.id
   WHERE public.has_role(auth.uid(), 'super_admin')
      OR public.has_role(auth.uid(), 'finance_officer')
      OR public.can_manage_university(u.id)
   GROUP BY u.id, u.name, u.management_fee_percent, u.billing_mode
$$;

REVOKE EXECUTE ON FUNCTION public.management_fee_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.management_fee_overview() TO authenticated, service_role;