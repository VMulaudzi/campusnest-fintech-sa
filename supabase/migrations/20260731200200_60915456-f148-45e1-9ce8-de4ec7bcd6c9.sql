CREATE TABLE public.building_budgets (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  period_month date NOT NULL,
  budget_income numeric NOT NULL DEFAULT 0,
  budget_expense numeric NOT NULL DEFAULT 0,
  threshold_pct numeric NOT NULL DEFAULT 10,
  notes text,
  created_by uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (accommodation_id, period_month)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.building_budgets TO authenticated;
GRANT ALL ON public.building_budgets TO service_role;

ALTER TABLE public.building_budgets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "budgets owner manage" ON public.building_budgets
  FOR ALL TO authenticated
  USING (public.owns_accommodation(accommodation_id))
  WITH CHECK (public.owns_accommodation(accommodation_id));

CREATE POLICY "budgets staff manage" ON public.building_budgets
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role) OR public.has_role(auth.uid(), 'manager'::app_role) OR public.has_role(auth.uid(), 'finance_officer'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role) OR public.has_role(auth.uid(), 'manager'::app_role) OR public.has_role(auth.uid(), 'finance_officer'::app_role));

CREATE TRIGGER building_budgets_set_updated_at
  BEFORE UPDATE ON public.building_budgets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_building_budgets_acc_period ON public.building_budgets (accommodation_id, period_month);