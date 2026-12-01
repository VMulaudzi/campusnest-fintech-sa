CREATE TABLE public.building_finance_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  entry_date date NOT NULL DEFAULT CURRENT_DATE,
  direction text NOT NULL CHECK (direction IN ('income','expense')),
  category text NOT NULL DEFAULT 'other',
  amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  description text,
  maintenance_request_id uuid REFERENCES public.maintenance_requests(id) ON DELETE SET NULL,
  is_recurring boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX building_finance_entries_acc_date_idx ON public.building_finance_entries (accommodation_id, entry_date);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.building_finance_entries TO authenticated;
GRANT ALL ON public.building_finance_entries TO service_role;

ALTER TABLE public.building_finance_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "finance entries staff manage"
ON public.building_finance_entries
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'manager'::app_role)
  OR public.has_role(auth.uid(), 'finance_officer'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'manager'::app_role)
  OR public.has_role(auth.uid(), 'finance_officer'::app_role)
);

CREATE POLICY "finance entries owner manage"
ON public.building_finance_entries
FOR ALL
TO authenticated
USING (public.owns_accommodation(accommodation_id))
WITH CHECK (public.owns_accommodation(accommodation_id));

CREATE TRIGGER trg_building_finance_entries_updated
BEFORE UPDATE ON public.building_finance_entries
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();