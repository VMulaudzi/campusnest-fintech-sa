DO $$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.raise_security_alert(text,text,numeric,numeric,numeric,uuid)'::regprocedure) INTO d;
  EXECUTE replace(d, '/admin/security-alerts?b=', '/admin/emergency-alerts?b=');
  SELECT pg_get_functiondef('public.cancel_security_alert(uuid,text)'::regprocedure) INTO d;
  EXECUTE replace(d, '/admin/security-alerts?b=', '/admin/emergency-alerts?b=');
END $$;