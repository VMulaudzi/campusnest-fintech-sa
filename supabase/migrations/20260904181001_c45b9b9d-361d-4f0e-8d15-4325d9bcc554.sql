
-- 1. Backfill student campus from application accommodation / preferred campus
UPDATE public.students s
SET campus_id = sub.campus_id, updated_at = now()
FROM (
  SELECT a.student_id, COALESCE(acc.campus_id, pacc.campus_id, a.preferred_campus_id) AS campus_id
  FROM public.applications a
  LEFT JOIN public.accommodations acc ON acc.id = a.accommodation_id
  LEFT JOIN public.accommodations pacc ON pacc.id = a.preferred_accommodation_id
  WHERE COALESCE(acc.campus_id, pacc.campus_id, a.preferred_campus_id) IS NOT NULL
) sub
WHERE s.id = sub.student_id AND s.campus_id IS NULL;

-- 2. Allow application entries in the admin action log
ALTER TABLE public.admin_action_log DROP CONSTRAINT IF EXISTS admin_action_log_area_check;
ALTER TABLE public.admin_action_log
  ADD CONSTRAINT admin_action_log_area_check
  CHECK (area = ANY (ARRAY['enquiry'::text, 'payment_request'::text, 'application'::text]));

-- 3. Access helper
CREATE OR REPLACE FUNCTION public.can_manage_university(_university_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(auth.uid(), 'super_admin'::app_role)
      OR (
        (public.has_role(auth.uid(), 'university_staff'::app_role)
         OR public.has_role(auth.uid(), 'campus_admin'::app_role))
        AND public.staff_scope_university(_university_id)
      );
$$;

-- 4. List applications for an institution
CREATE OR REPLACE FUNCTION public.university_applications(_university_id uuid)
RETURNS TABLE (
  id uuid,
  status text,
  academic_year integer,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  applicant_full_name text,
  preferred_room_type text,
  screening_notes text,
  notes text,
  funding_type text,
  funder_name text,
  student_id uuid,
  student_name text,
  student_number text,
  student_email text,
  campus_name text,
  residence_name text,
  document_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.id,
         a.status::text,
         a.academic_year,
         a.submitted_at,
         a.reviewed_at,
         a.applicant_full_name,
         a.preferred_room_type::text,
         a.screening_notes,
         a.notes,
         a.funding_type,
         a.funder_name,
         a.student_id,
         nullif(trim(coalesce(s.first_name,'') || ' ' || coalesce(s.last_name,'')), '') AS student_name,
         s.student_number,
         s.email,
         c.name AS campus_name,
         COALESCE(acc.name, pacc.name) AS residence_name,
         (SELECT count(*)::int FROM public.application_documents d WHERE d.application_id = a.id)
  FROM public.applications a
  LEFT JOIN public.students s ON s.id = a.student_id
  LEFT JOIN public.accommodations acc ON acc.id = a.accommodation_id
  LEFT JOIN public.accommodations pacc ON pacc.id = a.preferred_accommodation_id
  LEFT JOIN public.campuses c
    ON c.id = COALESCE(s.campus_id, acc.campus_id, pacc.campus_id, a.preferred_campus_id)
  WHERE public.can_manage_university(_university_id)
    AND EXISTS (
      SELECT 1 FROM public.campuses cc
      WHERE cc.university_id = _university_id
        AND cc.id IN (s.campus_id, acc.campus_id, pacc.campus_id, a.preferred_campus_id)
    )
  ORDER BY a.submitted_at DESC NULLS LAST
  LIMIT 500;
$$;

-- 5. Record a decision
CREATE OR REPLACE FUNCTION public.university_decide_application(
  _application_id uuid,
  _status text,
  _notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uni uuid;
  _old text;
  _label text;
  _email text;
BEGIN
  IF _status NOT IN ('under_review','waitlisted','approved','rejected') THEN
    RAISE EXCEPTION 'Invalid decision';
  END IF;

  SELECT cc.university_id, a.status::text,
         coalesce(a.applicant_full_name, trim(coalesce(s.first_name,'') || ' ' || coalesce(s.last_name,'')))
    INTO _uni, _old, _label
  FROM public.applications a
  LEFT JOIN public.students s ON s.id = a.student_id
  LEFT JOIN public.accommodations acc ON acc.id = a.accommodation_id
  LEFT JOIN public.accommodations pacc ON pacc.id = a.preferred_accommodation_id
  LEFT JOIN public.campuses cc
    ON cc.id = COALESCE(s.campus_id, acc.campus_id, pacc.campus_id, a.preferred_campus_id)
  WHERE a.id = _application_id;

  IF _uni IS NULL OR NOT public.can_manage_university(_uni) THEN
    RAISE EXCEPTION 'Not allowed to decide this application';
  END IF;

  UPDATE public.applications
     SET status = _status::application_status,
         reviewed_at = now(),
         reviewed_by = auth.uid(),
         screening_notes = COALESCE(nullif(trim(coalesce(_notes,'')), ''), screening_notes),
         under_review_at = CASE WHEN _status = 'under_review' THEN now() ELSE under_review_at END,
         waitlisted_at = CASE WHEN _status = 'waitlisted' THEN now() ELSE waitlisted_at END,
         approved_at = CASE WHEN _status = 'approved' THEN now() ELSE approved_at END,
         rejected_at = CASE WHEN _status = 'rejected' THEN now() ELSE rejected_at END,
         updated_at = now()
   WHERE id = _application_id;

  SELECT u.email INTO _email FROM auth.users u WHERE u.id = auth.uid();

  INSERT INTO public.admin_action_log (area, record_id, record_label, action, details, actor_user_id, actor_email)
  VALUES ('application', _application_id, COALESCE(_label, 'Application'), 'status_changed',
          jsonb_build_object('status', jsonb_build_object('from', _old, 'to', _status),
                             'notes', nullif(trim(coalesce(_notes,'')), '')),
          auth.uid(), _email);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.can_manage_university(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.university_applications(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.university_decide_application(uuid, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.university_applications(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.university_decide_application(uuid, text, text) TO authenticated;
