CREATE TABLE public.apply_funnel_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL CHECK (event_type IN ('apply_click','apply_signin_required','apply_form_view','apply_return_after_auth','apply_submitted')),
  source text,
  path text,
  session_id text,
  user_id uuid,
  referrer text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX apply_funnel_events_type_time_idx ON public.apply_funnel_events (event_type, created_at DESC);
CREATE INDEX apply_funnel_events_session_idx ON public.apply_funnel_events (session_id);

GRANT INSERT ON public.apply_funnel_events TO anon, authenticated;
GRANT SELECT ON public.apply_funnel_events TO authenticated;
GRANT ALL ON public.apply_funnel_events TO service_role;

ALTER TABLE public.apply_funnel_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "apply_funnel_insert_anon" ON public.apply_funnel_events
  FOR INSERT TO anon WITH CHECK (user_id IS NULL);

CREATE POLICY "apply_funnel_insert_auth" ON public.apply_funnel_events
  FOR INSERT TO authenticated WITH CHECK (user_id IS NULL OR user_id = auth.uid());

CREATE POLICY "apply_funnel_read_staff" ON public.apply_funnel_events
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'));