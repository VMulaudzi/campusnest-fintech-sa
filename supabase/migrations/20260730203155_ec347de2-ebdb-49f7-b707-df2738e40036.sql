-- Application documents (private, per-user folder)
CREATE POLICY "students manage own application files"
ON storage.objects FOR ALL TO authenticated
USING (bucket_id = 'application-documents' AND (storage.foldername(name))[1] = auth.uid()::text)
WITH CHECK (bucket_id = 'application-documents' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "housing staff read application files"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'application-documents' AND (
    public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'campus_admin')
    OR public.has_role(auth.uid(), 'manager') OR public.has_role(auth.uid(), 'university_staff')
  )
);

CREATE POLICY "housing admins manage application files"
ON storage.objects FOR ALL TO authenticated
USING (bucket_id = 'application-documents' AND (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'campus_admin') OR public.has_role(auth.uid(), 'manager')))
WITH CHECK (bucket_id = 'application-documents' AND (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'campus_admin') OR public.has_role(auth.uid(), 'manager')));

-- Accommodation photos (viewable by anyone, managed by admins)
CREATE POLICY "anyone can view accommodation photos"
ON storage.objects FOR SELECT TO anon, authenticated
USING (bucket_id = 'accommodation-photos');

CREATE POLICY "housing admins manage accommodation photos"
ON storage.objects FOR ALL TO authenticated
USING (bucket_id = 'accommodation-photos' AND (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'campus_admin') OR public.has_role(auth.uid(), 'manager')))
WITH CHECK (bucket_id = 'accommodation-photos' AND (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'campus_admin') OR public.has_role(auth.uid(), 'manager')));