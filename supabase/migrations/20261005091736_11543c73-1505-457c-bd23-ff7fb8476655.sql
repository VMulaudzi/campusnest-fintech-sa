DROP POLICY IF EXISTS "provider_token_upload_maintenance_photos" ON storage.objects;
CREATE POLICY "provider_token_upload_maintenance_photos" ON storage.objects FOR INSERT TO anon, authenticated
WITH CHECK (bucket_id='maintenance-photos' AND (storage.foldername(name))[1]='provider'
 AND EXISTS (SELECT 1 FROM public.maintenance_requests r
   WHERE r.completion_token IS NOT NULL
     AND (r.completion_token)::text=(storage.foldername(objects.name))[2]
     AND r.status IN ('open','assigned','in_progress','awaiting_parts')));