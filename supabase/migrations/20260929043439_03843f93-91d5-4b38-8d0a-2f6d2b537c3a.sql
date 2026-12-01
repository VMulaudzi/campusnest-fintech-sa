DROP POLICY IF EXISTS "students read own maintenance photos" ON storage.objects;
DROP POLICY IF EXISTS "students upload maintenance photos" ON storage.objects;
CREATE POLICY "students read own maintenance photos" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'maintenance-photos' AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$' AND public.is_student_owner(((storage.foldername(name))[1])::uuid));
CREATE POLICY "students upload maintenance photos" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'maintenance-photos' AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$' AND public.is_student_owner(((storage.foldername(name))[1])::uuid));
CREATE POLICY "reporters upload own maintenance photos" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'maintenance-photos' AND (storage.foldername(name))[1] = 'reporter' AND (storage.foldername(name))[2] = auth.uid()::text);
CREATE POLICY "reporters read own maintenance photos" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'maintenance-photos' AND (storage.foldername(name))[1] = 'reporter' AND (storage.foldername(name))[2] = auth.uid()::text);
CREATE POLICY "operators read attached maintenance photos" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'maintenance-photos' AND EXISTS (
  SELECT 1 FROM public.maintenance_requests r
  WHERE objects.name = ANY (r.photo_paths)
    AND (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'manager')
      OR public.staff_sees_accommodation(r.accommodation_id) OR public.owns_accommodation(r.accommodation_id))));