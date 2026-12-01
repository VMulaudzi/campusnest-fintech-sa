CREATE POLICY "providers manage own accommodation photos"
ON storage.objects
FOR ALL
TO authenticated
USING (
  bucket_id = 'accommodation-photos'
  AND public.has_role(auth.uid(), 'accommodation_provider')
  AND public.owns_accommodation(((storage.foldername(name))[1])::uuid)
)
WITH CHECK (
  bucket_id = 'accommodation-photos'
  AND public.has_role(auth.uid(), 'accommodation_provider')
  AND public.owns_accommodation(((storage.foldername(name))[1])::uuid)
);