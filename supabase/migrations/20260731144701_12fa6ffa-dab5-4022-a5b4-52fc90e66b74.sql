CREATE TABLE public.coach_error_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  conversation_id uuid,
  stage text NOT NULL,
  error_message text NOT NULL,
  error_code text,
  is_permission_error boolean NOT NULL DEFAULT false,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_coach_error_log_created_at ON public.coach_error_log (created_at DESC);
CREATE INDEX idx_coach_error_log_stage ON public.coach_error_log (stage);

GRANT INSERT ON public.coach_error_log TO authenticated;
GRANT SELECT, DELETE ON public.coach_error_log TO authenticated;
GRANT ALL ON public.coach_error_log TO service_role;

ALTER TABLE public.coach_error_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "coach_error_log_insert_own"
  ON public.coach_error_log FOR INSERT TO authenticated
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

CREATE POLICY "coach_error_log_admin_read"
  ON public.coach_error_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'));

CREATE POLICY "coach_error_log_admin_delete"
  ON public.coach_error_log FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));