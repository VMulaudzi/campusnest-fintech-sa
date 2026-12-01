ALTER TABLE public.user_consents ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz;
GRANT UPDATE ON public.user_consents TO authenticated;
CREATE POLICY "Users can withdraw their own consent" ON public.user_consents FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.can_view_student_id_doc(_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _owner = auth.uid()
    OR public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'manager')
    OR EXISTS (
      SELECT 1 FROM public.students s JOIN public.campuses c ON c.id = s.campus_id
      WHERE s.user_id = _owner
        AND (public.has_role(auth.uid(),'university_staff') OR public.has_role(auth.uid(),'university_approver'))
        AND public.can_manage_university(c.university_id)
    )
$$;

CREATE TABLE public.student_id_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  document_type text NOT NULL DEFAULT 'sa_id',
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  retain_until date NOT NULL DEFAULT (current_date + interval '12 months'),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sid_type CHECK (document_type IN ('sa_id','passport','asylum_permit','other')),
  CONSTRAINT sid_mime CHECK (mime_type IN ('application/pdf','image/jpeg','image/png')),
  CONSTRAINT sid_size CHECK (size_bytes > 0 AND size_bytes <= 10485760)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_id_documents TO authenticated;
GRANT ALL ON public.student_id_documents TO service_role;
ALTER TABLE public.student_id_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "View allowed ID docs" ON public.student_id_documents FOR SELECT TO authenticated USING (public.can_view_student_id_doc(user_id));
CREATE POLICY "Student adds own ID doc with consent" ON public.student_id_documents FOR INSERT TO authenticated WITH CHECK (
  user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.user_consents uc WHERE uc.user_id = auth.uid() AND uc.consent_type = 'id_document' AND uc.withdrawn_at IS NULL));
CREATE POLICY "Owner or super admin deletes ID doc" ON public.student_id_documents FOR DELETE TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'super_admin'));
CREATE POLICY "Super admin updates ID doc" ON public.student_id_documents FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'super_admin'));
CREATE TRIGGER trg_sid_updated BEFORE UPDATE ON public.student_id_documents FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.id_document_access_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.student_id_documents(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  accessed_by uuid NOT NULL,
  action text NOT NULL DEFAULT 'view',
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.id_document_access_log TO authenticated;
GRANT ALL ON public.id_document_access_log TO service_role;
ALTER TABLE public.id_document_access_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Log own access" ON public.id_document_access_log FOR INSERT TO authenticated WITH CHECK (accessed_by = auth.uid() AND public.can_view_student_id_doc(owner_user_id));
CREATE POLICY "Super admin or owner reads log" ON public.id_document_access_log FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'super_admin') OR owner_user_id = auth.uid());

CREATE TABLE public.privacy_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  request_type text NOT NULL CHECK (request_type IN ('access','correction','deletion','objection')),
  details text CHECK (char_length(details) <= 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','completed','declined')),
  resolution_note text CHECK (char_length(resolution_note) <= 2000),
  handled_by uuid,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.privacy_requests TO authenticated;
GRANT ALL ON public.privacy_requests TO service_role;
ALTER TABLE public.privacy_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Students create own requests" ON public.privacy_requests FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND status = 'open');
CREATE POLICY "Read own or staff" ON public.privacy_requests FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'manager'));
CREATE POLICY "Staff handle requests" ON public.privacy_requests FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'manager')) WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'manager'));
CREATE TRIGGER trg_pr_updated BEFORE UPDATE ON public.privacy_requests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY "sid upload own folder" ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'student-id-documents' AND (storage.foldername(name))[1] = auth.uid()::text
  AND EXISTS (SELECT 1 FROM public.user_consents uc WHERE uc.user_id = auth.uid() AND uc.consent_type = 'id_document' AND uc.withdrawn_at IS NULL));
CREATE POLICY "sid read allowed" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'student-id-documents' AND public.can_view_student_id_doc(((storage.foldername(name))[1])::uuid));
CREATE POLICY "sid delete own or super admin" ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'student-id-documents' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.has_role(auth.uid(),'super_admin')));