ALTER TABLE public.internet_speed_tests ADD COLUMN IF NOT EXISTS screenshot_path text;
CREATE POLICY "users upload own speedtest screenshots" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'speedtest-screenshots' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "read speedtest screenshots in scope" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'speedtest-screenshots' AND (
  (storage.foldername(name))[1] = auth.uid()::text
  OR EXISTS (SELECT 1 FROM public.internet_speed_tests t WHERE t.screenshot_path = storage.objects.name)
));