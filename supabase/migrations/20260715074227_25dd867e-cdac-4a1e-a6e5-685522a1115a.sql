
-- Add parent link on applications for re-inspections
ALTER TABLE public.accreditation_applications
  ADD COLUMN IF NOT EXISTS parent_application_id uuid REFERENCES public.accreditation_applications(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS inspection_round integer NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_acc_apps_parent ON public.accreditation_applications(parent_application_id);

-- Remediation plans (one per conditional application)
CREATE TABLE IF NOT EXISTS public.accreditation_remediations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL UNIQUE REFERENCES public.accreditation_applications(id) ON DELETE CASCADE,
  resubmission_date date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','submitted','closed','cancelled')),
  summary text,
  submitted_at timestamptz,
  reinspection_application_id uuid REFERENCES public.accreditation_applications(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_remediations TO authenticated;
GRANT ALL ON public.accreditation_remediations TO service_role;
ALTER TABLE public.accreditation_remediations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super_admin manages remediations" ON public.accreditation_remediations
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'super_admin'))
  WITH CHECK (public.has_role(auth.uid(),'super_admin'));

CREATE TRIGGER trg_remediations_updated
  BEFORE UPDATE ON public.accreditation_remediations
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Checklist items (auto-seeded from failing criteria, editable)
CREATE TABLE IF NOT EXISTS public.accreditation_remediation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  remediation_id uuid NOT NULL REFERENCES public.accreditation_remediations(id) ON DELETE CASCADE,
  criterion_id uuid REFERENCES public.accreditation_scorecard_criteria(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  is_critical boolean NOT NULL DEFAULT false,
  original_score numeric,
  max_score numeric,
  action_required text,
  evidence_note text,
  is_done boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_remediation_items TO authenticated;
GRANT ALL ON public.accreditation_remediation_items TO service_role;
ALTER TABLE public.accreditation_remediation_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super_admin manages remediation items" ON public.accreditation_remediation_items
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'super_admin'))
  WITH CHECK (public.has_role(auth.uid(),'super_admin'));

CREATE INDEX IF NOT EXISTS idx_remed_items_remid ON public.accreditation_remediation_items(remediation_id);

CREATE TRIGGER trg_remediation_items_updated
  BEFORE UPDATE ON public.accreditation_remediation_items
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Function: open a remediation plan for a conditional application, seed items from failing criteria
CREATE OR REPLACE FUNCTION public.open_remediation_plan(_application_id uuid, _resubmission_date date, _summary text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _rem_id uuid;
  _pass_status text;
BEGIN
  SELECT pass_status INTO _pass_status FROM public.accreditation_applications WHERE id = _application_id;
  IF _pass_status IS NULL THEN RAISE EXCEPTION 'Application not found'; END IF;

  INSERT INTO public.accreditation_remediations (application_id, resubmission_date, summary, created_by)
  VALUES (_application_id, _resubmission_date, _summary, auth.uid())
  ON CONFLICT (application_id) DO UPDATE
    SET resubmission_date = EXCLUDED.resubmission_date,
        summary = COALESCE(EXCLUDED.summary, accreditation_remediations.summary),
        status = CASE WHEN accreditation_remediations.status = 'closed' THEN 'open' ELSE accreditation_remediations.status END
  RETURNING id INTO _rem_id;

  -- Seed items for failing / low-scoring criteria (not N/A, not full-marks)
  INSERT INTO public.accreditation_remediation_items
    (remediation_id, criterion_id, title, description, is_critical, original_score, max_score, sort_order)
  SELECT
    _rem_id, c.id, c.code || ' — ' || c.title, c.description, c.is_critical,
    s.score, c.max_score, sec.sort_order * 100 + c.sort_order
  FROM public.accreditation_scores s
  JOIN public.accreditation_scorecard_criteria c ON c.id = s.criterion_id
  JOIN public.accreditation_scorecard_sections sec ON sec.id = c.section_id
  WHERE s.application_id = _application_id
    AND s.is_not_applicable = false
    AND (s.score IS NULL OR s.score < c.max_score)
  ON CONFLICT DO NOTHING;

  RETURN _rem_id;
END; $$;

-- Function: create a new inspection round (new scorecard version = new application)
CREATE OR REPLACE FUNCTION public.submit_reinspection(_remediation_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _rem record;
  _src record;
  _new_id uuid;
  _next_round integer;
BEGIN
  SELECT * INTO _rem FROM public.accreditation_remediations WHERE id = _remediation_id;
  IF _rem IS NULL THEN RAISE EXCEPTION 'Remediation not found'; END IF;
  IF _rem.reinspection_application_id IS NOT NULL THEN
    RETURN _rem.reinspection_application_id;
  END IF;

  SELECT * INTO _src FROM public.accreditation_applications WHERE id = _rem.application_id;

  SELECT COALESCE(MAX(inspection_round), 0) + 1 INTO _next_round
  FROM public.accreditation_applications
  WHERE accommodation_id = _src.accommodation_id;

  INSERT INTO public.accreditation_applications
    (accommodation_id, reference, status, scorecard_id, parent_application_id, inspection_round, assessor_name, created_by)
  VALUES
    (_src.accommodation_id,
     COALESCE(_src.reference,'ACC') || '-R' || _next_round,
     'submitted', _src.scorecard_id, _src.id, _next_round,
     _src.assessor_name, auth.uid())
  RETURNING id INTO _new_id;

  UPDATE public.accreditation_remediations
    SET status = 'submitted', submitted_at = now(), reinspection_application_id = _new_id
    WHERE id = _remediation_id;

  RETURN _new_id;
END; $$;

GRANT EXECUTE ON FUNCTION public.open_remediation_plan(uuid,date,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_reinspection(uuid) TO authenticated;
