-- ============================================================
-- Sign-in attempt tracking + lockout
-- ============================================================
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE TABLE public.login_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  succeeded boolean NOT NULL DEFAULT false,
  user_agent text,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX login_attempts_email_time_idx ON public.login_attempts (lower(email), created_at DESC);

GRANT SELECT ON public.login_attempts TO authenticated;
GRANT ALL ON public.login_attempts TO service_role;

ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins read login attempts"
  ON public.login_attempts FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

-- Tunables kept in one place.
CREATE OR REPLACE FUNCTION public.login_lockout_config()
RETURNS TABLE (max_failures int, window_minutes int, lock_minutes int)
LANGUAGE sql IMMUTABLE AS $$ SELECT 5, 15, 15 $$;

REVOKE EXECUTE ON FUNCTION public.login_lockout_config() FROM anon, authenticated;

-- Current lockout state for an email. Deliberately reveals nothing about
-- whether the account exists: an unknown email simply has zero failures.
CREATE OR REPLACE FUNCTION public.login_attempt_status(_email text)
RETURNS TABLE (locked boolean, failures int, retry_after timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cfg record;
  last_fail timestamptz;
  n int;
BEGIN
  SELECT * INTO cfg FROM public.login_lockout_config();
  SELECT count(*), max(created_at) INTO n, last_fail
  FROM public.login_attempts
  WHERE lower(email) = lower(coalesce(_email, ''))
    AND succeeded = false
    AND created_at > now() - make_interval(mins => cfg.window_minutes);

  IF n >= cfg.max_failures THEN
    RETURN QUERY SELECT true, n, last_fail + make_interval(mins => cfg.lock_minutes);
  ELSE
    RETURN QUERY SELECT false, coalesce(n, 0), NULL::timestamptz;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.login_attempt_status(text) TO anon, authenticated;

-- Records an attempt. A success clears the failure streak for that email.
CREATE OR REPLACE FUNCTION public.record_login_attempt(
  _email text,
  _succeeded boolean,
  _reason text DEFAULT NULL,
  _user_agent text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cfg record;
  fails int;
BEGIN
  IF coalesce(trim(_email), '') = '' THEN RETURN; END IF;

  INSERT INTO public.login_attempts (email, succeeded, reason, user_agent)
  VALUES (lower(trim(_email)), coalesce(_succeeded, false), left(_reason, 200), left(_user_agent, 300));

  IF _succeeded THEN
    DELETE FROM public.login_attempts
    WHERE lower(email) = lower(trim(_email)) AND succeeded = false;
    RETURN;
  END IF;

  SELECT * INTO cfg FROM public.login_lockout_config();
  SELECT count(*) INTO fails
  FROM public.login_attempts
  WHERE lower(email) = lower(trim(_email))
    AND succeeded = false
    AND created_at > now() - make_interval(mins => cfg.window_minutes);

  -- Alert super admins the moment an account crosses the threshold.
  IF fails = cfg.max_failures THEN
    INSERT INTO public.notifications (user_id, title, body, kind, link)
    SELECT ur.user_id,
           'Account temporarily locked',
           'Repeated failed sign-in attempts for ' || lower(trim(_email)) ||
           '. Sign-in is blocked for ' || cfg.lock_minutes || ' minutes.',
           'security',
           '/admin/security-alerts'
    FROM public.user_roles ur
    WHERE ur.role = 'super_admin';
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_login_attempt(text, boolean, text, text) TO anon, authenticated;

-- Housekeeping: keep the table small.
CREATE OR REPLACE FUNCTION public.purge_login_attempts()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.login_attempts WHERE created_at < now() - interval '30 days';
$$;

REVOKE EXECUTE ON FUNCTION public.purge_login_attempts() FROM anon, authenticated;

SELECT cron.schedule(
  'purge-login-attempts',
  '20 3 * * *',
  $$ SELECT public.purge_login_attempts(); $$
);