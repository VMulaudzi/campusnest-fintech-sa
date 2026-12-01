ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS funding_categories jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.bursary_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  funder_id uuid REFERENCES public.funders(id) ON DELETE SET NULL,
  bursary_id uuid REFERENCES public.bursaries(id) ON DELETE SET NULL,
  application_id uuid REFERENCES public.applications(id) ON DELETE SET NULL,
  university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL,
  academic_year integer NOT NULL,
  period_month date NOT NULL,
  resident boolean NOT NULL DEFAULT false,
  categories jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_amount numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','declined')),
  confirmed_by uuid,
  confirmed_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, period_month)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bursary_confirmations TO authenticated;
GRANT ALL ON public.bursary_confirmations TO service_role;

ALTER TABLE public.bursary_confirmations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins and finance manage bursary confirmations"
  ON public.bursary_confirmations FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'grow_link_admin')
    OR public.has_role(auth.uid(), 'finance_officer')
    OR public.has_role(auth.uid(), 'university_staff')
    OR public.has_role(auth.uid(), 'university_approver')
    OR public.has_role(auth.uid(), 'campus_admin')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'grow_link_admin')
    OR public.has_role(auth.uid(), 'finance_officer')
    OR public.has_role(auth.uid(), 'university_staff')
    OR public.has_role(auth.uid(), 'university_approver')
    OR public.has_role(auth.uid(), 'campus_admin')
  );

CREATE POLICY "Funders manage their own bursary confirmations"
  ON public.bursary_confirmations FOR ALL TO authenticated
  USING (funder_id IS NOT NULL AND public.owns_funder(funder_id))
  WITH CHECK (funder_id IS NOT NULL AND public.owns_funder(funder_id));

CREATE POLICY "Students view their own bursary confirmations"
  ON public.bursary_confirmations FOR SELECT TO authenticated
  USING (student_id = public.current_student_id());

CREATE INDEX IF NOT EXISTS bursary_confirmations_period_idx
  ON public.bursary_confirmations (period_month, funder_id);

CREATE TRIGGER update_bursary_confirmations_updated_at
  BEFORE UPDATE ON public.bursary_confirmations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();