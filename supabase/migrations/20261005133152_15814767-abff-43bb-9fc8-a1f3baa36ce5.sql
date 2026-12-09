CREATE OR REPLACE FUNCTION public.staff_sees_accommodation(_accommodation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.accommodations a
    JOIN public.campuses c ON c.id = a.campus_id
    WHERE a.id = _accommodation_id AND public.staff_scope_university(c.university_id)
  ) OR EXISTS (
    SELECT 1 FROM public.accommodation_universities au
    WHERE au.accommodation_id = _accommodation_id AND public.staff_scope_university(au.university_id)
  )
$$;

CREATE OR REPLACE FUNCTION public.staff_sees_student(_student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.campuses c ON c.id = s.campus_id
    WHERE s.id = _student_id AND public.staff_scope_university(c.university_id)
  ) OR EXISTS (
    SELECT 1 FROM public.allocations al
    JOIN public.rooms r ON r.id = al.room_id
    WHERE al.student_id = _student_id AND public.staff_sees_accommodation(r.accommodation_id)
  )
$$;

CREATE POLICY "university staff manage linked building allocations"
ON public.allocations FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'university_staff') AND public.staff_sees_room(room_id))
WITH CHECK (public.has_role(auth.uid(), 'university_staff') AND public.staff_sees_room(room_id));

CREATE POLICY "university staff read linked accreditation applications"
ON public.accreditation_applications FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'university_staff') AND public.staff_sees_accommodation(accommodation_id));

CREATE POLICY "university staff decide linked accreditation applications"
ON public.accreditation_applications FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'university_staff') AND public.staff_sees_accommodation(accommodation_id))
WITH CHECK (public.has_role(auth.uid(), 'university_staff') AND public.staff_sees_accommodation(accommodation_id));

CREATE POLICY "university staff manage linked inspections"
ON public.accreditation_inspections FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'university_staff') AND public.staff_sees_accreditation_application(application_id))
WITH CHECK (public.has_role(auth.uid(), 'university_staff') AND public.staff_sees_accreditation_application(application_id));

GRANT SELECT, UPDATE ON public.accreditation_applications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_inspections, public.allocations TO authenticated;

INSERT INTO public.staff_university_assignments (user_id, university_id)
SELECT u.id, uni.id FROM (VALUES
  ('94f5409a-24e4-46b2-9b44-10f01f6fa8f2','7655fe98-b390-45a3-8d97-213fa5531cc3'),
  ('c36df318-ea55-4d45-aa46-cc5fb89bf226','7655fe98-b390-45a3-8d97-213fa5531cc3'),
  ('702f8f4b-f84e-48ee-8127-03cb4c1972c1','32ebb923-1c89-41c4-b2ae-ad0b3db44691')
) v(uid, university_id)
JOIN auth.users u ON u.id = v.uid::uuid
JOIN public.universities uni ON uni.id = v.university_id::uuid
WHERE NOT EXISTS (SELECT 1 FROM public.staff_university_assignments s WHERE s.user_id = u.id);