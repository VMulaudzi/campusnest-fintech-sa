CREATE TABLE public.pdf_report_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  user_email text,
  report_type text NOT NULL,
  report_label text,
  target_id uuid,
  target_label text,
  action text NOT NULL DEFAULT 'download',
  status text NOT NULL DEFAULT 'success',
  stage text,
  error_message text,
  duration_ms integer,
  item_count integer,
  missing_photo_count integer,
  missing_assets jsonb NOT NULL DEFAULT '[]'::jsonb,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX pdf_report_logs_created_idx ON public.pdf_report_logs (created_at DESC);
CREATE INDEX pdf_report_logs_status_idx ON public.pdf_report_logs (status);
CREATE INDEX pdf_report_logs_user_idx ON public.pdf_report_logs (user_id);

GRANT SELECT, INSERT ON public.pdf_report_logs TO authenticated;
GRANT ALL ON public.pdf_report_logs TO service_role;

ALTER TABLE public.pdf_report_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pdf_logs_insert_own" ON public.pdf_report_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "pdf_logs_select_own" ON public.pdf_report_logs
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "pdf_logs_select_admin" ON public.pdf_report_logs
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'));