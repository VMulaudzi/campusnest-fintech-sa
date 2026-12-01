-- 1. room_asset_templates: restrict reads to staff/admin roles
DROP POLICY IF EXISTS "Authenticated can read room asset templates" ON public.room_asset_templates;
CREATE POLICY "Staff can read room asset templates"
ON public.room_asset_templates FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'campus_admin')
  OR public.has_role(auth.uid(), 'manager')
  OR public.has_role(auth.uid(), 'university_staff')
  OR public.has_role(auth.uid(), 'accommodation_provider')
);

-- 2. universities: only signed-in users
DROP POLICY IF EXISTS "Universities readable by all" ON public.universities;
CREATE POLICY "Universities readable by authenticated users"
ON public.universities FOR SELECT TO authenticated
USING (true);
REVOKE SELECT ON public.universities FROM anon;

-- 3. notification_preferences: scope policy to authenticated
DROP POLICY IF EXISTS "Users manage own notification preferences" ON public.notification_preferences;
CREATE POLICY "Users manage own notification preferences"
ON public.notification_preferences FOR ALL TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- 4. Revoke EXECUTE on SECURITY DEFINER functions that must not be API-callable
REVOKE ALL ON FUNCTION public.tg_maintenance_request_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_maintenance_accommodation_options() FROM anon;
REVOKE ALL ON FUNCTION public.provider_get_maintenance_request(uuid) FROM authenticated;
REVOKE ALL ON FUNCTION public.provider_complete_maintenance_request(uuid, text, text, numeric) FROM authenticated;
REVOKE ALL ON FUNCTION public.compute_accreditation_score(uuid) FROM PUBLIC, anon, authenticated;

-- 5. Enforce admin checks inside privileged RPCs that clients may call
CREATE OR REPLACE FUNCTION public.open_remediation_plan(_application_id uuid, _resubmission_date date, _summary text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _rem_id uuid;
  _pass_status text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT pass_status INTO _pass_status FROM public.accreditation_applications WHERE id = _application_id;
  IF _pass_status IS NULL THEN RAISE EXCEPTION 'Application not found'; END IF;

  INSERT INTO public.accreditation_remediations (application_id, resubmission_date, summary, created_by)
  VALUES (_application_id, _resubmission_date, _summary, auth.uid())
  ON CONFLICT (application_id) DO UPDATE
    SET resubmission_date = EXCLUDED.resubmission_date,
        summary = COALESCE(EXCLUDED.summary, accreditation_remediations.summary),
        status = CASE WHEN accreditation_remediations.status = 'closed' THEN 'open' ELSE accreditation_remediations.status END
  RETURNING id INTO _rem_id;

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
END; $function$;

CREATE OR REPLACE FUNCTION public.submit_reinspection(_remediation_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _rem record;
  _src record;
  _new_id uuid;
  _next_round integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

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
END; $function$;

REVOKE ALL ON FUNCTION public.open_remediation_plan(uuid, date, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_reinspection(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.open_remediation_plan(uuid, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_reinspection(uuid) TO authenticated;