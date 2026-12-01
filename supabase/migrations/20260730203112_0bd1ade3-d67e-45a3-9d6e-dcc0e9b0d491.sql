-- 1. Accommodation media
ALTER TABLE public.accommodations
  ADD COLUMN IF NOT EXISTS photos text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS description text;

-- 2. Application detail fields
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS course_of_study text,
  ADD COLUMN IF NOT EXISTS year_of_study integer,
  ADD COLUMN IF NOT EXISTS expected_completion_year integer,
  ADD COLUMN IF NOT EXISTS next_of_kin_name text,
  ADD COLUMN IF NOT EXISTS next_of_kin_relationship text,
  ADD COLUMN IF NOT EXISTS next_of_kin_phone text,
  ADD COLUMN IF NOT EXISTS next_of_kin_email text,
  ADD COLUMN IF NOT EXISTS funding_type text,
  ADD COLUMN IF NOT EXISTS funder_name text,
  ADD COLUMN IF NOT EXISTS funding_reference text,
  ADD COLUMN IF NOT EXISTS funding_contact_person text,
  ADD COLUMN IF NOT EXISTS funding_contact_email text,
  ADD COLUMN IF NOT EXISTS funding_contact_phone text,
  ADD COLUMN IF NOT EXISTS funding_amount numeric,
  ADD COLUMN IF NOT EXISTS payer_name text,
  ADD COLUMN IF NOT EXISTS payer_relationship text,
  ADD COLUMN IF NOT EXISTS payer_id_number text,
  ADD COLUMN IF NOT EXISTS payer_phone text,
  ADD COLUMN IF NOT EXISTS payer_email text,
  ADD COLUMN IF NOT EXISTS payer_employer text,
  ADD COLUMN IF NOT EXISTS preferred_accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL;

DO $$ BEGIN
  ALTER TABLE public.applications
    ADD CONSTRAINT applications_funding_type_check
    CHECK (funding_type IS NULL OR funding_type IN ('self','private_bursary','nsfas'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Application documents
CREATE TABLE IF NOT EXISTS public.application_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('id_copy','proof_of_registration','lease_agreement','other')),
  title text NOT NULL,
  storage_path text NOT NULL,
  file_size_bytes bigint,
  mime_type text,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.application_documents TO authenticated;
GRANT ALL ON public.application_documents TO service_role;

ALTER TABLE public.application_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "students manage own application documents"
ON public.application_documents FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.applications a WHERE a.id = application_id AND public.is_student_owner(a.student_id)))
WITH CHECK (EXISTS (SELECT 1 FROM public.applications a WHERE a.id = application_id AND public.is_student_owner(a.student_id)));

CREATE POLICY "operators read application documents"
ON public.application_documents FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'campus_admin')
  OR public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'university_staff')
);

CREATE POLICY "housing admins manage application documents"
ON public.application_documents FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'campus_admin') OR public.has_role(auth.uid(), 'manager'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'campus_admin') OR public.has_role(auth.uid(), 'manager'));

CREATE TRIGGER application_documents_set_updated_at
BEFORE UPDATE ON public.application_documents
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS application_documents_application_idx ON public.application_documents(application_id);

-- 4. Public browsing of accredited residences
GRANT SELECT ON public.accommodations TO anon;
CREATE POLICY "anyone can browse accredited accommodations"
ON public.accommodations FOR SELECT TO anon, authenticated
USING (accreditation_status = 'accredited');

-- 5. Updated submission RPC
DROP FUNCTION IF EXISTS public.submit_housing_application(uuid, integer, room_type, text);

CREATE OR REPLACE FUNCTION public.submit_housing_application(
  _campus_id uuid,
  _academic_year integer,
  _preferred_room_type room_type,
  _notes text DEFAULT NULL,
  _accommodation_id uuid DEFAULT NULL,
  _course_of_study text DEFAULT NULL,
  _year_of_study integer DEFAULT NULL,
  _expected_completion_year integer DEFAULT NULL,
  _next_of_kin_name text DEFAULT NULL,
  _next_of_kin_relationship text DEFAULT NULL,
  _next_of_kin_phone text DEFAULT NULL,
  _next_of_kin_email text DEFAULT NULL,
  _funding_type text DEFAULT NULL,
  _funder_name text DEFAULT NULL,
  _funding_reference text DEFAULT NULL,
  _funding_contact_person text DEFAULT NULL,
  _funding_contact_email text DEFAULT NULL,
  _funding_contact_phone text DEFAULT NULL,
  _funding_amount numeric DEFAULT NULL,
  _payer_name text DEFAULT NULL,
  _payer_relationship text DEFAULT NULL,
  _payer_id_number text DEFAULT NULL,
  _payer_phone text DEFAULT NULL,
  _payer_email text DEFAULT NULL,
  _payer_employer text DEFAULT NULL,
  _course_year integer DEFAULT NULL
) RETURNS uuid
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

  IF _funding_type IS NOT NULL AND _funding_type NOT IN ('self','private_bursary','nsfas') THEN
    RAISE EXCEPTION 'Invalid funding type';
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
    INSERT INTO public.students (first_name, last_name, email, phone, campus_id, course, year_of_study)
    VALUES (coalesce(nullif(_first, ''), 'Student'), coalesce(_last, '-'), _email, _phone, _campus_id, _course_of_study, _year_of_study)
    RETURNING id INTO _student_id;
  ELSE
    UPDATE public.students
      SET campus_id = coalesce(_campus_id, campus_id),
          course = coalesce(_course_of_study, course),
          year_of_study = coalesce(_year_of_study, year_of_study),
          updated_at = now()
      WHERE id = _student_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.applications a
    WHERE a.student_id = _student_id AND a.academic_year = _academic_year
      AND a.status NOT IN ('withdrawn', 'rejected')
  ) THEN
    RAISE EXCEPTION 'You already have an application for %', _academic_year;
  END IF;

  INSERT INTO public.applications (
    student_id, academic_year, preferred_campus_id, preferred_room_type, status, notes,
    accommodation_id, preferred_accommodation_id,
    course_of_study, year_of_study, expected_completion_year,
    next_of_kin_name, next_of_kin_relationship, next_of_kin_phone, next_of_kin_email,
    funding_type, funder_name, funding_reference, funding_contact_person,
    funding_contact_email, funding_contact_phone, funding_amount,
    payer_name, payer_relationship, payer_id_number, payer_phone, payer_email, payer_employer
  )
  VALUES (
    _student_id, _academic_year, _campus_id, _preferred_room_type, 'submitted', _notes,
    _accommodation_id, _accommodation_id,
    _course_of_study, coalesce(_year_of_study, _course_year), _expected_completion_year,
    _next_of_kin_name, _next_of_kin_relationship, _next_of_kin_phone, _next_of_kin_email,
    _funding_type, _funder_name, _funding_reference, _funding_contact_person,
    _funding_contact_email, _funding_contact_phone, _funding_amount,
    _payer_name, _payer_relationship, _payer_id_number, _payer_phone, _payer_email, _payer_employer
  )
  RETURNING id INTO _app_id;

  RETURN _app_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_housing_application(uuid, integer, room_type, text, uuid, text, integer, integer, text, text, text, text, text, text, text, text, text, text, numeric, text, text, text, text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_housing_application(uuid, integer, room_type, text, uuid, text, integer, integer, text, text, text, text, text, text, text, text, text, text, numeric, text, text, text, text, text, text, integer) TO authenticated;