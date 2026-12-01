DROP POLICY IF EXISTS "public reads accredited accommodation photos" ON storage.objects;
CREATE POLICY "public reads accredited accommodation photos"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (
    bucket_id = 'accommodation-photos'
    AND EXISTS (
      SELECT 1 FROM public.accommodations_public a
      WHERE a.id::text = (storage.foldername(objects.name))[1]
    )
  );
