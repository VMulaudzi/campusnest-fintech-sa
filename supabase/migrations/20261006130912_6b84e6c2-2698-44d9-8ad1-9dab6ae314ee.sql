ALTER TABLE public.funded_list_entries
  ADD COLUMN IF NOT EXISTS funding_status text NOT NULL DEFAULT 'funded',
  ADD COLUMN IF NOT EXISTS funder_name text;

CREATE OR REPLACE FUNCTION public.university_accommodation_ids(_university_id uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.id FROM public.accommodations a JOIN public.campuses c ON c.id = a.campus_id WHERE c.university_id = _university_id
  UNION
  SELECT au.accommodation_id FROM public.accommodation_universities au WHERE au.university_id = _university_id
$$;
REVOKE ALL ON FUNCTION public.university_accommodation_ids(uuid) FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.university_import_applications(_university_id uuid, _rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r jsonb; i int := 0; created int := 0; updated int := 0;
  errs jsonb := '[]'::jsonb;
  v_acc uuid; v_student uuid; v_app uuid; v_campus uuid;
  v_sn text; v_id text; v_name text; v_first text; v_last text; v_year int; v_type text; v_room text;
BEGIN
  IF NOT public.can_manage_university(_university_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  SELECT id INTO v_campus FROM public.campuses WHERE university_id = _university_id ORDER BY name LIMIT 1;
  FOR r IN SELECT * FROM jsonb_array_elements(_rows) LOOP
    i := i + 1;
    BEGIN
      v_sn := nullif(trim(r->>'student_number'),'');
      v_id := nullif(regexp_replace(coalesce(r->>'id_number',''),'\s','','g'),'');
      v_name := nullif(trim(r->>'full_name'),'');
      v_year := coalesce(nullif(r->>'academic_year','')::int, extract(year from now())::int + 1);
      v_room := nullif(lower(trim(r->>'room_type')),'');
      IF v_sn IS NULL THEN RAISE EXCEPTION 'Student number is missing'; END IF;
      IF v_name IS NULL THEN RAISE EXCEPTION 'Full name is missing'; END IF;
      IF v_id IS NULL THEN RAISE EXCEPTION 'ID or passport number is missing'; END IF;
      SELECT a.id INTO v_acc FROM public.accommodations a
       WHERE a.id IN (SELECT public.university_accommodation_ids(_university_id))
         AND lower(trim(a.name)) = lower(trim(r->>'residence')) LIMIT 1;
      IF v_acc IS NULL THEN RAISE EXCEPTION 'Residence "%" is not linked to this university', r->>'residence'; END IF;
      v_type := CASE WHEN v_id ~ '^\d{13}$' THEN 'sa_id' ELSE 'passport' END;

      SELECT id INTO v_student FROM public.students WHERE upper(trim(student_number)) = upper(v_sn) LIMIT 1;
      IF v_student IS NULL THEN SELECT id INTO v_student FROM public.students WHERE id_number = v_id LIMIT 1; END IF;
      IF v_student IS NULL THEN
        v_first := split_part(v_name,' ',1);
        v_last := coalesce(nullif(trim(substr(v_name, length(v_first)+1)),''), '-');
        INSERT INTO public.students (first_name,last_name,id_number,email,phone,campus_id,student_number,created_by)
        VALUES (v_first, v_last, v_id, nullif(trim(r->>'email'),''), nullif(trim(r->>'mobile'),''), v_campus, v_sn, auth.uid())
        RETURNING id INTO v_student;
      ELSE
        UPDATE public.students SET
          email = coalesce(email, nullif(trim(r->>'email'),'')),
          phone = coalesce(phone, nullif(trim(r->>'mobile'),'')),
          id_number = coalesce(id_number, v_id),
          student_number = coalesce(student_number, v_sn),
          campus_id = coalesce(campus_id, v_campus)
        WHERE id = v_student;
      END IF;

      SELECT id INTO v_app FROM public.applications
       WHERE student_id = v_student AND academic_year = v_year
         AND coalesce(accommodation_id, preferred_accommodation_id) = v_acc LIMIT 1;
      IF v_app IS NULL THEN
        INSERT INTO public.applications (student_id, preferred_accommodation_id, academic_year, preferred_room_type,
          applicant_full_name, applicant_id_number, applicant_id_type, passport_country, passport_expiry,
          funder_name, funding_source, preferred_campus_id, notes)
        VALUES (v_student, v_acc, v_year,
          CASE WHEN v_room IN ('single','sharing_double','sharing_triple','ensuite') THEN v_room::room_type END,
          v_name, v_id, v_type, nullif(trim(r->>'passport_country'),''), nullif(r->>'passport_expiry','')::date,
          nullif(trim(r->>'funder'),''), 'university_upload', v_campus, 'Bulk uploaded by university');
        created := created + 1;
      ELSE
        UPDATE public.applications SET applicant_full_name = v_name, applicant_id_number = v_id,
          funder_name = coalesce(nullif(trim(r->>'funder'),''), funder_name), updated_at = now()
        WHERE id = v_app;
        updated := updated + 1;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      errs := errs || jsonb_build_object('row', i, 'student_number', r->>'student_number', 'error', SQLERRM);
    END;
  END LOOP;
  RETURN jsonb_build_object('created', created, 'updated', updated, 'errors', errs);
END $$;
REVOKE ALL ON FUNCTION public.university_import_applications(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.university_import_applications(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.university_funded_residence_report(_university_id uuid, _year int)
RETURNS TABLE(residence_id uuid, residence text, source text, student_name text, student_number text, id_number text,
  room text, bed text, stay_status text, funder text, funding_status text, amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH accs AS (SELECT public.university_accommodation_ids(_university_id) id),
  people AS (
    SELECT DISTINCT ON (r.accommodation_id, s.id) r.accommodation_id acc, s.id sid, 'resident'::text src,
      r.room_number room, al.bed_label bed, al.status::text st
    FROM public.allocations al JOIN public.rooms r ON r.id = al.room_id JOIN public.students s ON s.id = al.student_id
    WHERE r.accommodation_id IN (SELECT id FROM accs) AND al.status IN ('active','pending')
    UNION ALL
    SELECT DISTINCT ON (coalesce(a.accommodation_id,a.preferred_accommodation_id), a.student_id)
      coalesce(a.accommodation_id,a.preferred_accommodation_id), a.student_id, 'applicant', NULL, NULL, a.status::text
    FROM public.applications a
    WHERE coalesce(a.accommodation_id,a.preferred_accommodation_id) IN (SELECT id FROM accs)
      AND a.academic_year = _year AND a.status <> 'withdrawn'
      AND NOT EXISTS (SELECT 1 FROM public.allocations al JOIN public.rooms r ON r.id = al.room_id
        WHERE al.student_id = a.student_id AND r.accommodation_id = coalesce(a.accommodation_id,a.preferred_accommodation_id) AND al.status IN ('active','pending'))
  )
  SELECT p.acc, ac.name, p.src, trim(concat_ws(' ', s.first_name, s.last_name)), s.student_number, s.id_number,
    p.room, p.bed, p.st,
    coalesce(f.funder_name, fu.name), coalesce(f.funding_status, 'no record'), f.amount
  FROM people p
  JOIN public.accommodations ac ON ac.id = p.acc
  JOIN public.students s ON s.id = p.sid
  LEFT JOIN LATERAL (
    SELECT e.* FROM public.funded_list_entries e
    WHERE e.academic_year = _year AND (e.university_id = _university_id OR e.university_id IS NULL)
      AND ((s.student_number IS NOT NULL AND upper(trim(e.student_number)) = upper(trim(s.student_number)))
        OR (s.id_number IS NOT NULL AND e.id_number = s.id_number))
    ORDER BY (e.university_id = _university_id) DESC NULLS LAST, e.updated_at DESC LIMIT 1
  ) f ON true
  LEFT JOIN public.funders fu ON fu.id = f.funder_id
  WHERE public.can_manage_university(_university_id)
  ORDER BY ac.name, p.src DESC, 4;
$$;
REVOKE ALL ON FUNCTION public.university_funded_residence_report(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.university_funded_residence_report(uuid, int) TO authenticated;