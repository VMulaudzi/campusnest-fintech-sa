ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS applicant_id_type text,
  ADD COLUMN IF NOT EXISTS passport_country text,
  ADD COLUMN IF NOT EXISTS passport_expiry date;

DROP FUNCTION IF EXISTS public.submit_housing_application(uuid,integer,room_type,text,uuid,text,integer,integer,text,text,text,text,text,text,text,text,text,text,numeric,text,text,text,text,text,text,integer,text,text,boolean,text);

CREATE OR REPLACE FUNCTION public.submit_housing_application(
  _campus_id uuid DEFAULT NULL::uuid,
  _academic_year integer DEFAULT NULL::integer,
  _preferred_room_type room_type DEFAULT 'single'::room_type,
  _notes text DEFAULT NULL::text,
  _accommodation_id uuid DEFAULT NULL::uuid,
  _course_of_study text DEFAULT NULL::text,
  _year_of_study integer DEFAULT NULL::integer,
  _expected_completion_year integer DEFAULT NULL::integer,
  _next_of_kin_name text DEFAULT NULL::text,
  _next_of_kin_relationship text DEFAULT NULL::text,
  _next_of_kin_phone text DEFAULT NULL::text,
  _next_of_kin_email text DEFAULT NULL::text,
  _funding_type text DEFAULT NULL::text,
  _funder_name text DEFAULT NULL::text,
  _funding_reference text DEFAULT NULL::text,
  _funding_contact_person text DEFAULT NULL::text,
  _funding_contact_email text DEFAULT NULL::text,
  _funding_contact_phone text DEFAULT NULL::text,
  _funding_amount numeric DEFAULT NULL::numeric,
  _payer_name text DEFAULT NULL::text,
  _payer_relationship text DEFAULT NULL::text,
  _payer_id_number text DEFAULT NULL::text,
  _payer_phone text DEFAULT NULL::text,
  _payer_email text DEFAULT NULL::text,
  _payer_employer text DEFAULT NULL::text,
  _course_year integer DEFAULT NULL::integer,
  _applicant_full_name text DEFAULT NULL::text,
  _applicant_id_number text DEFAULT NULL::text,
  _funder_liability_accepted boolean DEFAULT false,
  _funder_liability_signed_name text DEFAULT NULL::text,
  _applicant_id_type text DEFAULT 'sa_id',
  _passport_country text DEFAULT NULL::text,
  _passport_expiry date DEFAULT NULL::date
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _email text;
  _full_name text;
  _phone text;
  _student_id uuid;
  _app_id uuid;
  _first text;
  _last text;
  _resolved_campus uuid := _campus_id;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF _funding_type IS NOT NULL AND _funding_type NOT IN ('self','private_bursary','nsfas') THEN
    RAISE EXCEPTION 'Invalid funding type';
  END IF;

  IF _funding_type = 'self' AND coalesce(_funder_liability_accepted, false) = false THEN
    RAISE EXCEPTION 'Privately funded applications require the funder to accept liability';
  END IF;

  -- Identity is required: SA ID (exactly 13 digits) or passport with country and expiry.
  IF coalesce(_applicant_id_type, 'sa_id') NOT IN ('sa_id','passport') THEN
    RAISE EXCEPTION 'Invalid ID type';
  END IF;

  IF coalesce(_applicant_id_type, 'sa_id') = 'sa_id' THEN
    IF _applicant_id_number IS NULL OR _applicant_id_number !~ '^[0-9]{13}$' THEN
      RAISE EXCEPTION 'A valid 13-digit South African ID number is required';
    END IF;
  ELSE
    IF nullif(trim(coalesce(_applicant_id_number, '')), '') IS NULL THEN
      RAISE EXCEPTION 'A passport number is required';
    END IF;
    IF nullif(trim(coalesce(_passport_country, '')), '') IS NULL THEN
      RAISE EXCEPTION 'The passport country is required';
    END IF;
    IF _passport_expiry IS NULL THEN
      RAISE EXCEPTION 'The passport expiry date is required';
    END IF;
  END IF;

  IF _resolved_campus IS NULL AND _accommodation_id IS NOT NULL THEN
    SELECT a.campus_id INTO _resolved_campus FROM public.accommodations a WHERE a.id = _accommodation_id;
  END IF;

  SELECT email INTO _email FROM auth.users WHERE id = _uid;

  SELECT p.full_name, p.phone INTO _full_name, _phone
  FROM public.profiles p WHERE p.id = _uid;

  SELECT s.id INTO _student_id
  FROM public.students s
  WHERE s.email IS NOT NULL AND lower(s.email) = lower(_email)
  LIMIT 1;

  IF _student_id IS NULL THEN
    _first := split_part(coalesce(nullif(_applicant_full_name, ''), nullif(_full_name, ''), _email), ' ', 1);
    _last := nullif(trim(substring(coalesce(nullif(_applicant_full_name, ''), nullif(_full_name, ''), '') from position(' ' in coalesce(nullif(_applicant_full_name, ''), nullif(_full_name, ''), '') || ' '))), '');
    INSERT INTO public.students (first_name, last_name, email, phone, campus_id, course, year_of_study, id_number)
    VALUES (coalesce(nullif(_first, ''), 'Student'), coalesce(_last, '-'), _email, _phone, _resolved_campus, _course_of_study, _year_of_study, _applicant_id_number)
    RETURNING id INTO _student_id;
  ELSE
    UPDATE public.students
      SET campus_id = coalesce(_resolved_campus, campus_id),
          course = coalesce(_course_of_study, course),
          year_of_study = coalesce(_year_of_study, year_of_study),
          id_number = coalesce(nullif(_applicant_id_number, ''), id_number),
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
    payer_name, payer_relationship, payer_id_number, payer_phone, payer_email, payer_employer,
    applicant_full_name, applicant_id_number, applicant_id_type, passport_country, passport_expiry,
    funder_liability_accepted, funder_liability_signed_name, funder_liability_signed_at
  )
  VALUES (
    _student_id, _academic_year, _resolved_campus, _preferred_room_type, 'submitted', _notes,
    _accommodation_id, _accommodation_id,
    _course_of_study, coalesce(_year_of_study, _course_year), _expected_completion_year,
    _next_of_kin_name, _next_of_kin_relationship, _next_of_kin_phone, _next_of_kin_email,
    _funding_type, _funder_name, _funding_reference, _funding_contact_person,
    _funding_contact_email, _funding_contact_phone, _funding_amount,
    _payer_name, _payer_relationship, _payer_id_number, _payer_phone, _payer_email, _payer_employer,
    _applicant_full_name, coalesce(nullif(_applicant_id_number, ''), NULL),
    coalesce(_applicant_id_type, 'sa_id'),
    CASE WHEN coalesce(_applicant_id_type, 'sa_id') = 'passport' THEN nullif(trim(_passport_country), '') ELSE NULL END,
    CASE WHEN coalesce(_applicant_id_type, 'sa_id') = 'passport' THEN _passport_expiry ELSE NULL END,
    coalesce(_funder_liability_accepted, false), nullif(_funder_liability_signed_name, ''),
    CASE WHEN coalesce(_funder_liability_accepted, false) THEN now() ELSE NULL END
  )
  RETURNING id INTO _app_id;

  RETURN _app_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_housing_application(uuid,integer,room_type,text,uuid,text,integer,integer,text,text,text,text,text,text,text,text,text,text,numeric,text,text,text,text,text,text,integer,text,text,boolean,text,text,text,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_housing_application(uuid,integer,room_type,text,uuid,text,integer,integer,text,text,text,text,text,text,text,text,text,text,numeric,text,text,text,text,text,text,integer,text,text,boolean,text,text,text,date) TO authenticated;