DROP POLICY IF EXISTS "students manage own cv" ON storage.objects;
CREATE POLICY "students manage own cv" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'student-cvs' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'student-cvs' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "admins read cvs" ON storage.objects;
CREATE POLICY "admins read cvs" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'student-cvs' AND public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "employers read applicant profiles" ON public.student_profiles;
CREATE POLICY "employers read applicant profiles" ON public.student_profiles
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.opportunity_applications a
    JOIN public.opportunities o ON o.id = a.opportunity_id
    WHERE a.user_id = student_profiles.user_id
      AND o.posted_by = auth.uid()
  ));