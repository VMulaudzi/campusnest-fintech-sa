
-- Helper: does the current user's email own this student record?
CREATE OR REPLACE FUNCTION public.is_student_owner(_student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.students s
    JOIN auth.users u ON lower(u.email) = lower(s.email)
    WHERE s.id = _student_id AND u.id = auth.uid()
  )
$$;

CREATE OR REPLACE FUNCTION public.current_student_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id FROM public.students s
  JOIN auth.users u ON lower(u.email) = lower(s.email)
  WHERE u.id = auth.uid() LIMIT 1
$$;

-- Student read policies (additive; admin ALL policies remain)
CREATE POLICY "student reads own record" ON public.students
  FOR SELECT TO authenticated
  USING (public.is_student_owner(id));

CREATE POLICY "student reads own allocations" ON public.allocations
  FOR SELECT TO authenticated
  USING (public.is_student_owner(student_id));

CREATE POLICY "student reads own rooms" ON public.rooms
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.allocations a
    WHERE a.room_id = rooms.id AND public.is_student_owner(a.student_id)
  ));

CREATE POLICY "student reads own accommodations" ON public.accommodations
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.rooms r
    JOIN public.allocations a ON a.room_id = r.id
    WHERE r.accommodation_id = accommodations.id AND public.is_student_owner(a.student_id)
  ));

CREATE POLICY "student reads own verifications" ON public.asset_verifications
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.allocations a
    WHERE a.id = asset_verifications.allocation_id AND public.is_student_owner(a.student_id)
  ));

CREATE POLICY "student reads own verification items" ON public.asset_verification_items
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.asset_verifications v
    JOIN public.allocations a ON a.id = v.allocation_id
    WHERE v.id = asset_verification_items.verification_id AND public.is_student_owner(a.student_id)
  ));

-- Storage: allow students to read their own verification photos
-- Path format: {verification_id}/{item_id}/{intake|exit}-...
CREATE POLICY "Students read own verification photos"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'verification-photos'
    AND EXISTS (
      SELECT 1 FROM public.asset_verifications v
      JOIN public.allocations a ON a.id = v.allocation_id
      WHERE v.id::text = split_part(storage.objects.name, '/', 1)
        AND public.is_student_owner(a.student_id)
    )
  );
