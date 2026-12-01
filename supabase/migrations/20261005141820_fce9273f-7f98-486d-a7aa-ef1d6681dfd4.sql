
CREATE POLICY "Uni staff read agreements files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'university-agreements' AND public.can_manage_university(((storage.foldername(name))[1])::uuid));
CREATE POLICY "Uni staff upload agreements files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'university-agreements' AND public.can_manage_university(((storage.foldername(name))[1])::uuid));
CREATE POLICY "Uni staff delete agreements files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'university-agreements' AND public.can_manage_university(((storage.foldername(name))[1])::uuid));
