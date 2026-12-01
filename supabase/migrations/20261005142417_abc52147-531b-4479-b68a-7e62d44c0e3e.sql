
CREATE TABLE public.student_signed_leases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  lease_document_id uuid REFERENCES public.lease_documents(id) ON DELETE SET NULL,
  file_path text NOT NULL,
  file_name text,
  note text,
  uploaded_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.student_signed_leases TO authenticated;
GRANT ALL ON public.student_signed_leases TO service_role;
ALTER TABLE public.student_signed_leases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students manage own signed leases" ON public.student_signed_leases FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND s.user_id = auth.uid()))
  WITH CHECK (uploaded_by = auth.uid() AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND s.user_id = auth.uid()));
CREATE POLICY "Residence and staff read signed leases" ON public.student_signed_leases FOR SELECT TO authenticated
  USING (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin() OR public.staff_sees_accommodation(accommodation_id));
CREATE TRIGGER trg_student_signed_leases_updated BEFORE UPDATE ON public.student_signed_leases
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY "Students upload own signed lease files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'student-signed-leases' AND EXISTS (SELECT 1 FROM public.students s WHERE s.id::text = (storage.foldername(name))[2] AND s.user_id = auth.uid()));
CREATE POLICY "Read signed lease files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'student-signed-leases' AND (
    EXISTS (SELECT 1 FROM public.students s WHERE s.id::text = (storage.foldername(name))[2] AND s.user_id = auth.uid())
    OR public.owns_accommodation(((storage.foldername(name))[1])::uuid)
    OR public.is_portfolio_admin()
    OR public.staff_sees_accommodation(((storage.foldername(name))[1])::uuid)));
CREATE POLICY "Students delete own signed lease files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'student-signed-leases' AND EXISTS (SELECT 1 FROM public.students s WHERE s.id::text = (storage.foldername(name))[2] AND s.user_id = auth.uid()));
