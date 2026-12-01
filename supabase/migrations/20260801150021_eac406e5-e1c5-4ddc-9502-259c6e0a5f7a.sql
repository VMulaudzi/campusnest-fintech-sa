
CREATE POLICY "lease_docs_storage_read" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'lease-documents');

CREATE POLICY "lease_docs_storage_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'lease-documents' AND (public.owns_accommodation(((storage.foldername(name))[1])::uuid) OR public.is_portfolio_admin()));

CREATE POLICY "lease_docs_storage_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'lease-documents' AND (public.owns_accommodation(((storage.foldername(name))[1])::uuid) OR public.is_portfolio_admin()));

CREATE POLICY "lease_docs_storage_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'lease-documents' AND (public.owns_accommodation(((storage.foldername(name))[1])::uuid) OR public.is_portfolio_admin()));
