CREATE POLICY "handoff owner insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'download-handoff' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "handoff owner select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'download-handoff' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "handoff owner update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'download-handoff' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'download-handoff' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "handoff owner delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'download-handoff' AND (storage.foldername(name))[1] = auth.uid()::text);