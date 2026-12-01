
ALTER TABLE public.asset_verification_items
  ADD COLUMN IF NOT EXISTS photos jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE POLICY "Admins read verification photos"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'verification-photos' AND has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Admins upload verification photos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'verification-photos' AND has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Admins update verification photos"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'verification-photos' AND has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Admins delete verification photos"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'verification-photos' AND has_role(auth.uid(), 'super_admin'::app_role));
