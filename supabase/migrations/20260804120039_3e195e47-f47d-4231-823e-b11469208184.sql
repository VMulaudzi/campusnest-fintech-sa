CREATE TABLE public.thrive_followup_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  followup_id uuid NOT NULL REFERENCES public.thrive_alert_followups(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  file_name text NOT NULL,
  doc_type text NOT NULL DEFAULT 'other',
  mime_type text,
  size_bytes bigint,
  note text,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.thrive_followup_attachments TO authenticated;
GRANT ALL ON public.thrive_followup_attachments TO service_role;

ALTER TABLE public.thrive_followup_attachments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Support staff read Thrive follow-up attachments"
ON public.thrive_followup_attachments FOR SELECT TO authenticated
USING (public.can_view_support());

CREATE POLICY "Support staff add Thrive follow-up attachments"
ON public.thrive_followup_attachments FOR INSERT TO authenticated
WITH CHECK (public.can_manage_support());

CREATE POLICY "Support staff update Thrive follow-up attachments"
ON public.thrive_followup_attachments FOR UPDATE TO authenticated
USING (public.can_manage_support())
WITH CHECK (public.can_manage_support());

CREATE POLICY "Support staff delete Thrive follow-up attachments"
ON public.thrive_followup_attachments FOR DELETE TO authenticated
USING (public.can_manage_support());

CREATE INDEX idx_thrive_followup_attachments_followup
  ON public.thrive_followup_attachments (followup_id);

CREATE TRIGGER trg_thrive_followup_attachments_updated_at
BEFORE UPDATE ON public.thrive_followup_attachments
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY "Support staff read Thrive evidence files"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'thrive-evidence' AND public.can_view_support());

CREATE POLICY "Support staff upload Thrive evidence files"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'thrive-evidence' AND public.can_manage_support());

CREATE POLICY "Support staff update Thrive evidence files"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'thrive-evidence' AND public.can_manage_support())
WITH CHECK (bucket_id = 'thrive-evidence' AND public.can_manage_support());

CREATE POLICY "Support staff delete Thrive evidence files"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'thrive-evidence' AND public.can_manage_support());