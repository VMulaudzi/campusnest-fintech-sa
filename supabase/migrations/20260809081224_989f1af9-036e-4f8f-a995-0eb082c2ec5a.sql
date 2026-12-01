CREATE TABLE public.rate_limit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL,
  actor_user_id uuid,
  subject text,
  blocked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.rate_limit_events TO service_role;
GRANT SELECT ON public.rate_limit_events TO authenticated;

ALTER TABLE public.rate_limit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super admins read rate limit events"
  ON public.rate_limit_events FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

CREATE INDEX idx_rate_limit_events_actor ON public.rate_limit_events (scope, actor_user_id, created_at DESC);
CREATE INDEX idx_rate_limit_events_subject ON public.rate_limit_events (scope, subject, created_at DESC);

CREATE OR REPLACE FUNCTION public.purge_rate_limit_events()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.rate_limit_events WHERE created_at < now() - interval '7 days';
$$;

REVOKE ALL ON FUNCTION public.purge_rate_limit_events() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_rate_limit_events() TO service_role;