DROP POLICY IF EXISTS "Signed-in users can read pricing" ON public.platform_pricing;
CREATE POLICY "Relevant roles read pricing" ON public.platform_pricing FOR SELECT TO authenticated
USING (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'manager') OR has_role(auth.uid(),'grow_link_admin')
 OR has_role(auth.uid(),'finance_officer') OR has_role(auth.uid(),'accommodation_provider') OR has_role(auth.uid(),'reseller')
 OR has_role(auth.uid(),'university_staff') OR has_role(auth.uid(),'campus_admin') OR has_role(auth.uid(),'university_approver'));

DROP POLICY IF EXISTS "anyone signed in reads bundles" ON public.whatsapp_credit_bundles;
CREATE POLICY "Buyers and staff read bundles" ON public.whatsapp_credit_bundles FOR SELECT TO authenticated
USING (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'manager') OR has_role(auth.uid(),'grow_link_admin')
 OR has_role(auth.uid(),'finance_officer') OR has_role(auth.uid(),'accommodation_provider'));

DROP POLICY IF EXISTS "provider_token_upload_maintenance_photos" ON storage.objects;
CREATE POLICY "provider_token_upload_maintenance_photos" ON storage.objects FOR INSERT TO anon, authenticated
WITH CHECK (bucket_id='maintenance-photos' AND (storage.foldername(name))[1]='provider'
 AND EXISTS (SELECT 1 FROM public.maintenance_requests r
   WHERE r.completion_token IS NOT NULL
     AND (r.completion_token)::text=(storage.foldername(objects.name))[2]
     AND (storage.foldername(objects.name))[3]=(r.id)::text
     AND r.status IN ('assigned','in_progress','awaiting_parts')));