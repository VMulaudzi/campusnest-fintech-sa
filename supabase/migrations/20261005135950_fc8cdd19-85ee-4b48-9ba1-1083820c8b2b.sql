CREATE POLICY "uni staff read checklist" ON public.accreditation_checklist_items FOR SELECT TO authenticated USING (has_role(auth.uid(),'university_staff') AND staff_sees_accreditation_application(application_id));
CREATE POLICY "uni staff update checklist" ON public.accreditation_checklist_items FOR UPDATE TO authenticated USING (has_role(auth.uid(),'university_staff') AND staff_sees_accreditation_application(application_id)) WITH CHECK (has_role(auth.uid(),'university_staff') AND staff_sees_accreditation_application(application_id));
CREATE POLICY "uni staff read scores" ON public.accreditation_scores FOR SELECT TO authenticated USING (has_role(auth.uid(),'university_staff') AND staff_sees_accreditation_application(application_id));
CREATE POLICY "uni staff read scorecards" ON public.accreditation_scorecards FOR SELECT TO authenticated USING (has_role(auth.uid(),'university_staff'));
CREATE POLICY "uni staff read sections" ON public.accreditation_scorecard_sections FOR SELECT TO authenticated USING (has_role(auth.uid(),'university_staff'));
CREATE POLICY "uni staff read criteria" ON public.accreditation_scorecard_criteria FOR SELECT TO authenticated USING (has_role(auth.uid(),'university_staff'));
CREATE POLICY "uni staff read remediations" ON public.accreditation_remediations FOR SELECT TO authenticated USING (has_role(auth.uid(),'university_staff') AND staff_sees_accreditation_application(application_id));
CREATE POLICY "uni staff read remediation items" ON public.accreditation_remediation_items FOR SELECT TO authenticated USING (has_role(auth.uid(),'university_staff') AND EXISTS (SELECT 1 FROM public.accreditation_remediations r WHERE r.id = remediation_id AND staff_sees_accreditation_application(r.application_id)));
CREATE POLICY "uni staff read audit" ON public.accreditation_audit_log FOR SELECT TO authenticated USING (has_role(auth.uid(),'university_staff') AND staff_sees_accreditation_application(application_id));
CREATE POLICY "uni staff write audit" ON public.accreditation_audit_log FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(),'university_staff') AND staff_sees_accreditation_application(application_id));
CREATE POLICY "uni staff read accreditation files" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'accreditation-documents' AND has_role(auth.uid(),'university_staff') AND (
    EXISTS (SELECT 1 FROM public.accreditation_applications a WHERE a.id::text = (storage.foldername(name))[1] AND staff_sees_accommodation(a.accommodation_id))
    OR ((storage.foldername(name))[1] = 'building' AND staff_sees_accommodation(((storage.foldername(name))[2])::uuid))
  ));