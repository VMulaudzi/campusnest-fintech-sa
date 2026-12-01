CREATE TABLE public.provider_compliance_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  doc_type text NOT NULL,
  title text,
  reference_number text,
  file_name text,
  file_path text,
  file_size bigint,
  mime_type text,
  issued_on date,
  expires_on date,
  notes text,
  last_reminded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX provider_compliance_documents_user_idx ON public.provider_compliance_documents (user_id);
CREATE INDEX provider_compliance_documents_expiry_idx ON public.provider_compliance_documents (expires_on);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_compliance_documents TO authenticated;
GRANT ALL ON public.provider_compliance_documents TO service_role;

ALTER TABLE public.provider_compliance_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pcd_owner_all" ON public.provider_compliance_documents
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "pcd_reviewers_read" ON public.provider_compliance_documents
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role) OR public.has_role(auth.uid(), 'manager'::app_role));

CREATE TRIGGER provider_compliance_documents_updated_at
  BEFORE UPDATE ON public.provider_compliance_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.send_compliance_expiry_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  n integer := 0;
BEGIN
  FOR r IN
    SELECT id, user_id, doc_type, title, expires_on
    FROM public.provider_compliance_documents
    WHERE expires_on IS NOT NULL
      AND expires_on <= (current_date + INTERVAL '30 days')
      AND (last_reminded_at IS NULL OR last_reminded_at < now() - INTERVAL '7 days')
  LOOP
    INSERT INTO public.notifications (user_id, category, event_type, title, body, link, metadata)
    VALUES (
      r.user_id,
      'compliance',
      CASE WHEN r.expires_on < current_date THEN 'compliance_document_expired' ELSE 'compliance_document_expiring' END,
      CASE WHEN r.expires_on < current_date
        THEN COALESCE(r.title, replace(r.doc_type, '_', ' ')) || ' has expired'
        ELSE COALESCE(r.title, replace(r.doc_type, '_', ' ')) || ' expires soon' END,
      'Expiry date: ' || to_char(r.expires_on, 'DD Mon YYYY') || '. Upload a renewed copy to stay compliant.',
      '/admin/provider-dashboard',
      jsonb_build_object('document_id', r.id, 'expires_on', r.expires_on)
    );
    UPDATE public.provider_compliance_documents SET last_reminded_at = now() WHERE id = r.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.send_compliance_expiry_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_compliance_expiry_reminders() TO service_role;

SELECT cron.schedule(
  'compliance-expiry-reminders',
  '30 6 * * *',
  $$SELECT public.send_compliance_expiry_reminders();$$
);