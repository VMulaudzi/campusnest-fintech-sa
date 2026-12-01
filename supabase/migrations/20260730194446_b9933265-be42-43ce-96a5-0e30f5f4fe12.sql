-- 1. student_profiles additions
ALTER TABLE public.student_profiles
  ADD COLUMN IF NOT EXISTS student_type text NOT NULL DEFAULT 'public',
  ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;

DO $$ BEGIN
  ALTER TABLE public.student_profiles
    ADD CONSTRAINT student_profiles_student_type_chk CHECK (student_type IN ('resident','public'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. provider_applications
CREATE TABLE IF NOT EXISTS public.provider_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  company_name text NOT NULL,
  contact_person text,
  contact_email text,
  contact_phone text,
  property_name text NOT NULL,
  address text,
  city text,
  province text,
  university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL,
  campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL,
  distance_from_campus_km numeric,
  total_rooms integer,
  room_types text[] NOT NULL DEFAULT '{}',
  monthly_rate_min numeric,
  monthly_rate_max numeric,
  amenities text[] NOT NULL DEFAULT '{}',
  notes text,
  status text NOT NULL DEFAULT 'submitted',
  agreed_fee_per_student numeric,
  reviewer_notes text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT provider_applications_status_chk
    CHECK (status IN ('submitted','under_review','approved','rejected','onboarded'))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_applications TO authenticated;
GRANT INSERT ON public.provider_applications TO anon;
GRANT ALL ON public.provider_applications TO service_role;
ALTER TABLE public.provider_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "provider_apps_insert_any" ON public.provider_applications
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "provider_apps_select_own" ON public.provider_applications
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "provider_apps_staff_select" ON public.provider_applications
  FOR SELECT TO authenticated USING (
    public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'university_staff'));
CREATE POLICY "provider_apps_staff_update" ON public.provider_applications
  FOR UPDATE TO authenticated USING (
    public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'manager')) WITH CHECK (true);
CREATE POLICY "provider_apps_admin_delete" ON public.provider_applications
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'super_admin'));

CREATE TRIGGER trg_provider_apps_updated_at BEFORE UPDATE ON public.provider_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. invoices
CREATE TABLE IF NOT EXISTS public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_id uuid REFERENCES public.allocations(id) ON DELETE SET NULL,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  reference text,
  period_month date NOT NULL,
  issue_date date NOT NULL DEFAULT current_date,
  due_date date,
  amount numeric NOT NULL DEFAULT 0,
  amount_paid numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft',
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invoices_status_chk CHECK (status IN ('draft','issued','paid','overdue','void'))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoices TO authenticated;
GRANT ALL ON public.invoices TO service_role;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "invoices_student_select" ON public.invoices
  FOR SELECT TO authenticated USING (public.is_student_owner(student_id));
CREATE POLICY "invoices_staff_select" ON public.invoices
  FOR SELECT TO authenticated USING (
    public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'university_staff')
    OR public.has_role(auth.uid(),'finance_officer') OR public.has_role(auth.uid(),'accommodation_provider'));
CREATE POLICY "invoices_staff_write" ON public.invoices
  FOR ALL TO authenticated USING (
    public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'finance_officer'))
  WITH CHECK (
    public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'finance_officer'));

CREATE TRIGGER trg_invoices_updated_at BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.invoice_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  description text NOT NULL,
  quantity numeric NOT NULL DEFAULT 1,
  unit_amount numeric NOT NULL DEFAULT 0,
  line_total numeric NOT NULL DEFAULT 0,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoice_lines TO authenticated;
GRANT ALL ON public.invoice_lines TO service_role;
ALTER TABLE public.invoice_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY "invoice_lines_select" ON public.invoice_lines
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.invoices i WHERE i.id = invoice_id));
CREATE POLICY "invoice_lines_staff_write" ON public.invoice_lines
  FOR ALL TO authenticated USING (
    public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'finance_officer'))
  WITH CHECK (
    public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'manager') OR public.has_role(auth.uid(),'finance_officer'));

-- 4. accommodation_search_requests
CREATE TABLE IF NOT EXISTS public.accommodation_search_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  university_name text,
  campus_name text,
  room_type text,
  max_distance_km numeric,
  max_monthly_budget numeric,
  extra_notes text,
  results jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.accommodation_search_requests TO authenticated;
GRANT INSERT ON public.accommodation_search_requests TO anon;
GRANT ALL ON public.accommodation_search_requests TO service_role;
ALTER TABLE public.accommodation_search_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "acc_search_insert_any" ON public.accommodation_search_requests
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "acc_search_select_own" ON public.accommodation_search_requests
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "acc_search_staff_select" ON public.accommodation_search_requests
  FOR SELECT TO authenticated USING (
    public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'manager'));