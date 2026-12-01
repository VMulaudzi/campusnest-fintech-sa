-- 1. Merchant registry
CREATE TABLE public.pay_merchants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  merchant_type text NOT NULL DEFAULT 'accommodation',
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  owner_user_id uuid,
  contact_name text,
  contact_email text,
  contact_phone text,
  bank_reference text,
  status text NOT NULL DEFAULT 'active',
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_merchants TO authenticated;
GRANT ALL ON public.pay_merchants TO service_role;
ALTER TABLE public.pay_merchants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users can see active merchants"
  ON public.pay_merchants FOR SELECT TO authenticated
  USING (status = 'active' OR owner_user_id = auth.uid() OR public.is_pay_operator());
CREATE POLICY "Finance can add merchants"
  ON public.pay_merchants FOR INSERT TO authenticated
  WITH CHECK (public.is_pay_operator());
CREATE POLICY "Finance can update merchants"
  ON public.pay_merchants FOR UPDATE TO authenticated
  USING (public.is_pay_operator()) WITH CHECK (public.is_pay_operator());
CREATE POLICY "Finance can remove merchants"
  ON public.pay_merchants FOR DELETE TO authenticated
  USING (public.is_pay_operator());

CREATE TRIGGER pay_merchants_updated_at BEFORE UPDATE ON public.pay_merchants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Year schedules
CREATE TABLE public.pay_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES public.pay_wallets(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  merchant_id uuid REFERENCES public.pay_merchants(id) ON DELETE SET NULL,
  bursary_id uuid REFERENCES public.bursaries(id) ON DELETE SET NULL,
  category text NOT NULL DEFAULT 'accommodation',
  academic_year integer NOT NULL DEFAULT date_part('year', now())::int,
  start_month date NOT NULL,
  months integer NOT NULL DEFAULT 12,
  monthly_amount numeric(12,2) NOT NULL,
  total_amount numeric(12,2) NOT NULL,
  escrow_condition text,
  auto_authorize boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active',
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_schedules TO authenticated;
GRANT ALL ON public.pay_schedules TO service_role;
ALTER TABLE public.pay_schedules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Students see their own schedules"
  ON public.pay_schedules FOR SELECT TO authenticated
  USING (public.is_pay_operator() OR student_id = public.current_student_id()
         OR merchant_id IN (SELECT id FROM public.pay_merchants WHERE owner_user_id = auth.uid()));
CREATE POLICY "Finance manages schedules insert"
  ON public.pay_schedules FOR INSERT TO authenticated WITH CHECK (public.is_pay_operator());
CREATE POLICY "Finance manages schedules update"
  ON public.pay_schedules FOR UPDATE TO authenticated
  USING (public.is_pay_operator()) WITH CHECK (public.is_pay_operator());
CREATE POLICY "Finance manages schedules delete"
  ON public.pay_schedules FOR DELETE TO authenticated USING (public.is_pay_operator());

CREATE TRIGGER pay_schedules_updated_at BEFORE UPDATE ON public.pay_schedules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Monthly lines
CREATE TABLE public.pay_schedule_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL REFERENCES public.pay_schedules(id) ON DELETE CASCADE,
  period_month date NOT NULL,
  release_on date NOT NULL,
  amount numeric(12,2) NOT NULL,
  status text NOT NULL DEFAULT 'scheduled',
  allocation_id uuid REFERENCES public.pay_allocations(id) ON DELETE SET NULL,
  authorization_id uuid REFERENCES public.pay_authorizations(id) ON DELETE SET NULL,
  processed_at timestamptz,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (schedule_id, period_month)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_schedule_items TO authenticated;
GRANT ALL ON public.pay_schedule_items TO service_role;
ALTER TABLE public.pay_schedule_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Schedule lines follow the schedule"
  ON public.pay_schedule_items FOR SELECT TO authenticated
  USING (schedule_id IN (SELECT id FROM public.pay_schedules));
CREATE POLICY "Finance manages schedule lines insert"
  ON public.pay_schedule_items FOR INSERT TO authenticated WITH CHECK (public.is_pay_operator());
CREATE POLICY "Finance manages schedule lines update"
  ON public.pay_schedule_items FOR UPDATE TO authenticated
  USING (public.is_pay_operator()) WITH CHECK (public.is_pay_operator());
CREATE POLICY "Finance manages schedule lines delete"
  ON public.pay_schedule_items FOR DELETE TO authenticated USING (public.is_pay_operator());

CREATE TRIGGER pay_schedule_items_updated_at BEFORE UPDATE ON public.pay_schedule_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Link merchants and schedules into the existing payment tables
ALTER TABLE public.pay_authorizations
  ADD COLUMN merchant_id uuid REFERENCES public.pay_merchants(id) ON DELETE SET NULL,
  ADD COLUMN schedule_item_id uuid REFERENCES public.pay_schedule_items(id) ON DELETE SET NULL;
ALTER TABLE public.pay_allocations
  ADD COLUMN merchant_id uuid REFERENCES public.pay_merchants(id) ON DELETE SET NULL,
  ADD COLUMN schedule_item_id uuid REFERENCES public.pay_schedule_items(id) ON DELETE SET NULL;

CREATE INDEX idx_pay_schedule_items_due ON public.pay_schedule_items (status, release_on);
CREATE INDEX idx_pay_schedules_student ON public.pay_schedules (student_id);