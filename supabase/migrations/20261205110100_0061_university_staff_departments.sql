-- University staff departments: housing, finance, facilities, student_success.
-- Existing staff keep every department until their university narrows it.
ALTER TABLE public.staff_university_assignments
  ADD COLUMN departments text[] NOT NULL DEFAULT ARRAY['housing','finance','facilities','student_success'];
ALTER TABLE public.staff_university_assignments ADD CONSTRAINT staff_departments_valid
  CHECK (departments <@ ARRAY['housing','finance','facilities','student_success']::text[] AND cardinality(departments) > 0);

CREATE OR REPLACE FUNCTION public.staff_in_department(_dept text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.staff_university_assignments a
                  WHERE a.user_id = auth.uid() AND _dept = ANY (a.departments))
$$;

CREATE OR REPLACE FUNCTION public.my_staff_departments()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.departments FROM public.staff_university_assignments a WHERE a.user_id = auth.uid() LIMIT 1
$$;
GRANT EXECUTE ON FUNCTION public.my_staff_departments() TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_scope_university_dept(_university_id uuid, _dept text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.staff_scope_university(_university_id) AND public.staff_in_department(_dept)
$$;

CREATE OR REPLACE FUNCTION public.can_manage_university_dept(_university_id uuid, _dept text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'super_admin'::app_role)
      OR ((public.has_role(auth.uid(), 'university_staff'::app_role) OR public.has_role(auth.uid(), 'campus_admin'::app_role))
          AND public.staff_scope_university(_university_id)
          AND public.staff_in_department(_dept));
$$;

-- Housing: residences, rooms, accreditation, housing maintenance and allocations
-- are visible to university staff only in the housing department.
CREATE OR REPLACE FUNCTION public.staff_sees_accommodation(_accommodation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.staff_in_department('housing') AND (EXISTS (
    SELECT 1 FROM public.accommodations a
    JOIN public.campuses c ON c.id = a.campus_id
    WHERE a.id = _accommodation_id AND public.staff_scope_university(c.university_id)
  ) OR EXISTS (
    SELECT 1 FROM public.accommodation_universities au
    WHERE au.accommodation_id = _accommodation_id AND public.staff_scope_university(au.university_id)
  ))
$$;

-- Students: housing, finance and student success work with student records; facilities never does.
CREATE OR REPLACE FUNCTION public.staff_sees_student(_student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (public.staff_in_department('housing') OR public.staff_in_department('finance') OR public.staff_in_department('student_success'))
  AND (EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.campuses c ON c.id = s.campus_id
    WHERE s.id = _student_id AND public.staff_scope_university(c.university_id)
  ) OR EXISTS (
    SELECT 1 FROM public.allocations al
    JOIN public.rooms r ON r.id = al.room_id
    WHERE al.student_id = _student_id AND public.staff_sees_accommodation(r.accommodation_id)
  ))
$$;

-- Finance may read residence names/basics for payments to landlords (not rooms, issues or accreditation).
CREATE OR REPLACE FUNCTION public.staff_finance_sees_accommodation(_accommodation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.staff_in_department('finance') AND (EXISTS (
    SELECT 1 FROM public.accommodations a JOIN public.campuses c ON c.id = a.campus_id
    WHERE a.id = _accommodation_id AND public.staff_scope_university(c.university_id)
  ) OR EXISTS (
    SELECT 1 FROM public.accommodation_universities au
    WHERE au.accommodation_id = _accommodation_id AND public.staff_scope_university(au.university_id)
  ))
$$;
CREATE POLICY "finance staff read residences for payments" ON public.accommodations AS PERMISSIVE FOR SELECT TO authenticated
  USING (public.staff_finance_sees_accommodation(id));

DROP POLICY "maintenance staff can read providers" ON public.service_providers;
CREATE POLICY "maintenance staff can read providers" ON public.service_providers AS PERMISSIVE FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'campus_admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role)
         OR (has_role(auth.uid(), 'university_staff'::app_role) AND public.staff_in_department('housing')));

-- Student success: alumni office for university staff.
CREATE OR REPLACE FUNCTION public.can_manage_alumni(_university_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _university_id IS NOT NULL AND (
    public.can_manage_university_dept(_university_id, 'student_success')
    OR (public.has_role(auth.uid(), 'alumni_officer'::public.app_role)
        AND _university_id = public.staff_university_id())
  );
$$;

-- Departments are changed only by Grow-Link admins.
CREATE OR REPLACE FUNCTION public.set_staff_departments(_user_id uuid, _departments text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'super_admin'::app_role) OR public.has_role(auth.uid(), 'grow_link_admin'::app_role)) THEN
    RAISE EXCEPTION 'Only Grow-Link admins can change staff departments';
  END IF;
  UPDATE public.staff_university_assignments SET departments = _departments, updated_at = now() WHERE user_id = _user_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_staff_departments(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_staff_departments(uuid, text[]) TO authenticated;

-- Staff list shows departments (for the Accounts tab).
DROP FUNCTION IF EXISTS public.list_university_staff(uuid);
CREATE FUNCTION public.list_university_staff(_university_id uuid)
RETURNS TABLE(user_id uuid, full_name text, email text, departments text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.user_id, p.full_name, p.email, a.departments
    FROM public.staff_university_assignments a
    LEFT JOIN public.profiles p ON p.id = a.user_id
   WHERE a.university_id = _university_id
     AND public.can_manage_university(_university_id)
   ORDER BY p.full_name NULLS LAST
$$;
REVOKE EXECUTE ON FUNCTION public.list_university_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_university_staff(uuid) TO authenticated;

-- Re-scope existing university-staff policies by department (rewrites the scope calls in place).
DO $mig$
DECLARE r record; _dept text; _q text; _w text; _sql text;
BEGIN
  FOR r IN SELECT * FROM pg_policies WHERE schemaname = 'public'
            AND (coalesce(qual,'') || coalesce(with_check,'')) ~ '(staff_scope_university|staff_university_id|can_manage_university)'
  LOOP
    _dept := CASE
      WHEN r.tablename IN ('bursary_confirmations','funded_list_entries','pay_batch_events','pay_batch_items','pay_batches','pay_escrow_accounts','pay_escrow_ledger','pay_exceptions','pay_funding_allocations','pay_student_funding_profiles','pay_student_ledger_entries','pay_student_payouts','pay_upload_errors','university_credits') THEN 'finance'
      WHEN r.tablename IN ('accreditation_requirements','allocation_conflicts','provider_applications','university_agreements') THEN 'housing'
      WHEN r.tablename LIKE 'campus\_%' ESCAPE '\' AND r.tablename <> 'campuses' THEN 'facilities'
      ELSE NULL END;
    CONTINUE WHEN _dept IS NULL;
    _q := r.qual; _w := r.with_check;
    _q := regexp_replace(_q, 'can_manage_university\(([^()]+)\)', 'can_manage_university_dept(\1, ''' || _dept || ''')', 'g');
    _q := regexp_replace(_q, 'staff_scope_university\(([^()]+)\)', 'staff_scope_university_dept(\1, ''' || _dept || ''')', 'g');
    _q := replace(_q, 'staff_university_id()', '(CASE WHEN staff_in_department(''' || _dept || ''') THEN staff_university_id() END)');
    _w := regexp_replace(_w, 'can_manage_university\(([^()]+)\)', 'can_manage_university_dept(\1, ''' || _dept || ''')', 'g');
    _w := regexp_replace(_w, 'staff_scope_university\(([^()]+)\)', 'staff_scope_university_dept(\1, ''' || _dept || ''')', 'g');
    _w := replace(_w, 'staff_university_id()', '(CASE WHEN staff_in_department(''' || _dept || ''') THEN staff_university_id() END)');
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
    _sql := format('CREATE POLICY %I ON public.%I AS %s FOR %s TO %s', r.policyname, r.tablename, r.permissive, r.cmd, array_to_string(r.roles, ', '));
    IF _q IS NOT NULL THEN _sql := _sql || ' USING (' || _q || ')'; END IF;
    IF _w IS NOT NULL THEN _sql := _sql || ' WITH CHECK (' || _w || ')'; END IF;
    EXECUTE _sql;
  END LOOP;

  -- University funding screens belong to finance.
  FOR _sql IN SELECT pg_get_functiondef(p.oid) FROM pg_proc p
               WHERE p.pronamespace = 'public'::regnamespace
                 AND p.proname IN ('university_funding_overview','university_gap_requests','university_decide_gap_request')
  LOOP
    EXECUTE regexp_replace(_sql, 'public\.staff_scope_university\(([^()]+)\)', 'public.staff_scope_university_dept(\1, ''finance'')', 'g');
  END LOOP;
END $mig$;