
-- Add photo storage column
ALTER TABLE public.maintenance_requests
  ADD COLUMN IF NOT EXISTS photo_paths text[] NOT NULL DEFAULT '{}';

-- Ensure grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_requests TO authenticated;
GRANT ALL ON public.maintenance_requests TO service_role;

-- Students: view/create their own maintenance requests
DROP POLICY IF EXISTS "students view own maintenance" ON public.maintenance_requests;
CREATE POLICY "students view own maintenance"
  ON public.maintenance_requests FOR SELECT TO authenticated
  USING (student_id IS NOT NULL AND public.is_student_owner(student_id));

DROP POLICY IF EXISTS "students create own maintenance" ON public.maintenance_requests;
CREATE POLICY "students create own maintenance"
  ON public.maintenance_requests FOR INSERT TO authenticated
  WITH CHECK (student_id IS NOT NULL AND public.is_student_owner(student_id) AND status = 'open');

-- Storage RLS for maintenance-photos: student can upload/read files under their student_id/ prefix
DROP POLICY IF EXISTS "students upload maintenance photos" ON storage.objects;
CREATE POLICY "students upload maintenance photos"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'maintenance-photos'
    AND public.is_student_owner((storage.foldername(name))[1]::uuid)
  );

DROP POLICY IF EXISTS "students read own maintenance photos" ON storage.objects;
CREATE POLICY "students read own maintenance photos"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'maintenance-photos'
    AND public.is_student_owner((storage.foldername(name))[1]::uuid)
  );

DROP POLICY IF EXISTS "admins manage maintenance photos" ON storage.objects;
CREATE POLICY "admins manage maintenance photos"
  ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'maintenance-photos' AND public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (bucket_id = 'maintenance-photos' AND public.has_role(auth.uid(), 'super_admin'));
