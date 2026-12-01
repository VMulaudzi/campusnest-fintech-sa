-- Students can read their own housing applications
CREATE POLICY "students read own applications"
ON public.applications
FOR SELECT
TO authenticated
USING (public.is_student_owner(student_id));

-- Secure submission path: find-or-create the student record, then create the application
CREATE OR REPLACE FUNCTION public.submit_housing_application(
  _campus_id uuid,
  _academic_year integer,
  _preferred_room_type room_type DEFAULT NULL,
  _notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _email text;
  _full_name text;
  _phone text;
  _student_id uuid;
  _app_id uuid;
  _first text;
  _last text;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT email INTO _email FROM auth.users WHERE id = _uid;

  SELECT p.full_name, p.phone INTO _full_name, _phone
  FROM public.profiles p WHERE p.id = _uid;

  SELECT s.id INTO _student_id
  FROM public.students s
  WHERE s.email IS NOT NULL AND lower(s.email) = lower(_email)
  LIMIT 1;

  IF _student_id IS NULL THEN
    _first := split_part(coalesce(nullif(_full_name, ''), _email), ' ', 1);
    _last := nullif(trim(substring(coalesce(nullif(_full_name, ''), '') from position(' ' in coalesce(nullif(_full_name, ''), '') || ' '))), '');
    INSERT INTO public.students (first_name, last_name, email, phone, campus_id)
    VALUES (coalesce(nullif(_first, ''), 'Student'), coalesce(_last, '-'), _email, _phone, _campus_id)
    RETURNING id INTO _student_id;
  ELSE
    UPDATE public.students
      SET campus_id = coalesce(_campus_id, campus_id), updated_at = now()
      WHERE id = _student_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.applications a
    WHERE a.student_id = _student_id AND a.academic_year = _academic_year
      AND a.status NOT IN ('withdrawn', 'rejected')
  ) THEN
    RAISE EXCEPTION 'You already have an application for %', _academic_year;
  END IF;

  INSERT INTO public.applications (student_id, academic_year, preferred_campus_id, preferred_room_type, status, notes)
  VALUES (_student_id, _academic_year, _campus_id, _preferred_room_type, 'submitted', _notes)
  RETURNING id INTO _app_id;

  RETURN _app_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_housing_application(uuid, integer, room_type, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_housing_application(uuid, integer, room_type, text) TO authenticated;