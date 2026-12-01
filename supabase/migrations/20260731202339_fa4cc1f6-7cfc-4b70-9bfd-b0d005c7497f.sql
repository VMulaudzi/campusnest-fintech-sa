CREATE TABLE public.suspicious_request_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL CHECK (event_type IN ('definer_function_denied','search_permission_denied','repeated_access_denied','privileged_write_denied','other')),
  severity text NOT NULL DEFAULT 'warning' CHECK (severity IN ('info','warning','critical')),
  surface text NOT NULL,
  path text,
  error_code text,
  error_message text,
  actor_user_id uuid,
  actor_email text,
  actor_roles text[] NOT NULL DEFAULT '{}',
  request_count integer NOT NULL DEFAULT 1,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  acknowledged_at timestamptz,
  acknowledged_by uuid,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX suspicious_request_alerts_created_idx ON public.suspicious_request_alerts (created_at DESC);
CREATE INDEX suspicious_request_alerts_open_idx ON public.suspicious_request_alerts (acknowledged_at) WHERE acknowledged_at IS NULL;

GRANT SELECT, UPDATE ON public.suspicious_request_alerts TO authenticated;
GRANT ALL ON public.suspicious_request_alerts TO service_role;

ALTER TABLE public.suspicious_request_alerts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins read suspicious alerts"
  ON public.suspicious_request_alerts FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Super admins acknowledge suspicious alerts"
  ON public.suspicious_request_alerts FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE TRIGGER suspicious_request_alerts_updated_at
  BEFORE UPDATE ON public.suspicious_request_alerts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Core recorder: dedupes bursts, escalates severity, notifies super admins.
CREATE OR REPLACE FUNCTION public.record_suspicious_request(
  _event_type text,
  _surface text,
  _path text DEFAULT NULL,
  _error_code text DEFAULT NULL,
  _error_message text DEFAULT NULL,
  _actor_user_id uuid DEFAULT NULL,
  _actor_email text DEFAULT NULL,
  _details jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_count integer;
  v_severity text;
  v_roles text[];
  v_admin record;
BEGIN
  IF _event_type IS NULL OR _event_type NOT IN
     ('definer_function_denied','search_permission_denied','repeated_access_denied','privileged_write_denied','other') THEN
    _event_type := 'other';
  END IF;

  SELECT coalesce(array_agg(role::text), '{}') INTO v_roles
  FROM public.user_roles WHERE user_id = _actor_user_id;

  -- Group repeats from the same actor + surface within 5 minutes.
  SELECT id, request_count INTO v_id, v_count
  FROM public.suspicious_request_alerts
  WHERE surface = _surface
    AND event_type = _event_type
    AND acknowledged_at IS NULL
    AND actor_user_id IS NOT DISTINCT FROM _actor_user_id
    AND last_seen_at > now() - interval '5 minutes'
  ORDER BY last_seen_at DESC
  LIMIT 1;

  IF v_id IS NOT NULL THEN
    v_count := v_count + 1;
    UPDATE public.suspicious_request_alerts
    SET request_count = v_count,
        last_seen_at = now(),
        severity = CASE WHEN v_count >= 5 THEN 'critical'
                        WHEN v_count >= 3 THEN 'warning'
                        ELSE severity END,
        error_code = coalesce(_error_code, error_code),
        error_message = coalesce(_error_message, error_message)
    WHERE id = v_id;
    RETURN v_id;
  END IF;

  v_severity := CASE
    WHEN _event_type IN ('definer_function_denied','privileged_write_denied') THEN 'critical'
    ELSE 'warning' END;

  INSERT INTO public.suspicious_request_alerts (
    event_type, severity, surface, path, error_code, error_message,
    actor_user_id, actor_email, actor_roles, details
  ) VALUES (
    _event_type, v_severity, _surface, _path, _error_code, left(coalesce(_error_message, ''), 500),
    _actor_user_id, _actor_email, coalesce(v_roles, '{}'), coalesce(_details, '{}'::jsonb)
  ) RETURNING id INTO v_id;

  FOR v_admin IN SELECT user_id FROM public.user_roles WHERE role = 'super_admin' LOOP
    INSERT INTO public.notifications (user_id, category, event_type, title, body, link, metadata)
    VALUES (
      v_admin.user_id,
      'security',
      'suspicious_request',
      CASE WHEN v_severity = 'critical' THEN 'Critical: suspicious request blocked' ELSE 'Suspicious request blocked' END,
      coalesce(_actor_email, 'An unidentified user') || ' was denied on ' || _surface,
      '/admin/suspicious-activity',
      jsonb_build_object('alert_id', v_id, 'event_type', _event_type, 'surface', _surface)
    );
  END LOOP;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_suspicious_request(text,text,text,text,text,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_suspicious_request(text,text,text,text,text,uuid,text,jsonb) TO service_role;

-- Caller-facing reporter: attributes the event to the signed-in user only.
CREATE OR REPLACE FUNCTION public.report_suspicious_request(
  _event_type text,
  _surface text,
  _path text DEFAULT NULL,
  _error_code text DEFAULT NULL,
  _error_message text DEFAULT NULL,
  _details jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
BEGIN
  SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();
  PERFORM public.record_suspicious_request(
    _event_type, left(coalesce(_surface, 'unknown'), 200), left(coalesce(_path, ''), 300),
    left(coalesce(_error_code, ''), 50), _error_message, auth.uid(), v_email, coalesce(_details, '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.report_suspicious_request(text,text,text,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_suspicious_request(text,text,text,text,text,jsonb) TO authenticated, anon, service_role;

-- Bridge existing access-denied audit entries into the alerting stream.
CREATE OR REPLACE FUNCTION public.alert_on_denied_access()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.event_type IN ('denied_view','denied_write') THEN
    PERFORM public.record_suspicious_request(
      CASE WHEN NEW.event_type = 'denied_write' THEN 'privileged_write_denied' ELSE 'repeated_access_denied' END,
      coalesce(NEW.module, 'unknown module'),
      NEW.path,
      NULL,
      NULL,
      NEW.actor_user_id,
      NEW.actor_email,
      coalesce(NEW.details, '{}'::jsonb)
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.alert_on_denied_access() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS access_audit_log_alert ON public.access_audit_log;
CREATE TRIGGER access_audit_log_alert
  AFTER INSERT ON public.access_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.alert_on_denied_access();