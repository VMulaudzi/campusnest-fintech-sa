-- 1. Alert store -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.permission_change_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  command_tag text NOT NULL,
  object_type text,
  object_identity text,
  severity text NOT NULL DEFAULT 'info',
  is_critical boolean NOT NULL DEFAULT false,
  summary text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id uuid,
  actor_email text,
  db_user text,
  acknowledged_at timestamptz,
  acknowledged_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_perm_alerts_created ON public.permission_change_alerts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_perm_alerts_open ON public.permission_change_alerts (acknowledged_at) WHERE acknowledged_at IS NULL;

GRANT SELECT, UPDATE ON public.permission_change_alerts TO authenticated;
GRANT ALL ON public.permission_change_alerts TO service_role;
REVOKE INSERT, DELETE ON public.permission_change_alerts FROM authenticated, anon;

ALTER TABLE public.permission_change_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read permission alerts" ON public.permission_change_alerts;
CREATE POLICY "Admins read permission alerts"
ON public.permission_change_alerts FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'campus_admin')
  OR public.has_role(auth.uid(), 'finance_officer')
);

DROP POLICY IF EXISTS "Admins acknowledge permission alerts" ON public.permission_change_alerts;
CREATE POLICY "Admins acknowledge permission alerts"
ON public.permission_change_alerts FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

-- 2. Which objects count as critical -----------------------------------------
CREATE OR REPLACE FUNCTION public.is_critical_secured_object(_identity text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT _identity ~ ('(^|\.|\s)public\.(' ||
    'user_roles|profiles|students|student_profiles|allocations|applications|' ||
    'maintenance_requests|maintenance_request_audit|opportunities|opportunity_applications|' ||
    'gap_funding_requests|bursaries|disbursements|disbursement_requests|ledger_transactions|' ||
    'nexus_audit_log|permission_change_alerts|access_audit_log|accreditation_applications|' ||
    'has_role|is_maintenance_operator|current_student_id|is_student_owner' ||
  ')(\M|$)')
$$;
REVOKE ALL ON FUNCTION public.is_critical_secured_object(text) FROM PUBLIC, anon, authenticated;

-- 3. Recording + notifying ----------------------------------------------------
CREATE OR REPLACE FUNCTION public._record_permission_change(
  _command_tag text, _object_type text, _object_identity text, _details jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _critical boolean := public.is_critical_secured_object(COALESCE(_object_identity, ''));
  _summary text;
  _admins uuid[];
BEGIN
  _summary := _command_tag ||
    CASE WHEN _object_identity IS NOT NULL THEN ' on ' || _object_identity ELSE '' END;

  INSERT INTO public.permission_change_alerts
    (command_tag, object_type, object_identity, severity, is_critical, summary, details,
     actor_user_id, actor_email, db_user)
  VALUES
    (_command_tag, _object_type, _object_identity,
     CASE WHEN _critical THEN 'critical' ELSE 'info' END,
     _critical, _summary, COALESCE(_details, '{}'::jsonb),
     auth.uid(), public._actor_email(), current_user);

  SELECT array_agg(user_id) INTO _admins FROM public.user_roles WHERE role = 'super_admin';
  IF _admins IS NOT NULL THEN
    PERFORM public._notify_users(
      _admins, 'security',
      CASE WHEN _critical THEN 'permission_change_critical' ELSE 'permission_change' END,
      CASE WHEN _critical THEN 'Permission change on a critical table' ELSE 'Database permission change' END,
      _summary || ' (by ' || COALESCE(public._actor_email(), current_user) || ')',
      '/admin/security',
      jsonb_build_object('command_tag', _command_tag, 'object_identity', _object_identity, 'critical', _critical)
    );
  END IF;
END $$;
REVOKE ALL ON FUNCTION public._record_permission_change(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- 4. Event triggers on permission-related DDL ---------------------------------
CREATE OR REPLACE FUNCTION public.tg_evt_permission_change()
RETURNS event_trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE r record;
BEGIN
  IF tg_tag NOT IN ('GRANT','REVOKE','CREATE POLICY','ALTER POLICY','DROP POLICY',
                    'ALTER TABLE','CREATE FUNCTION','ALTER FUNCTION','SECURITY LABEL',
                    'ALTER DEFAULT PRIVILEGES','CREATE TRIGGER','DROP TRIGGER') THEN
    RETURN;
  END IF;

  FOR r IN SELECT * FROM pg_event_trigger_ddl_commands() LOOP
    IF r.schema_name IS DISTINCT FROM 'public' AND COALESCE(r.object_identity,'') NOT LIKE 'public.%' THEN
      CONTINUE;
    END IF;
    -- ALTER TABLE only matters here when it toggles row level security
    IF tg_tag = 'ALTER TABLE' AND NOT public.is_critical_secured_object(COALESCE(r.object_identity,'')) THEN
      CONTINUE;
    END IF;
    PERFORM public._record_permission_change(
      tg_tag, r.object_type, r.object_identity,
      jsonb_build_object('schema', r.schema_name, 'in_extension', r.in_extension)
    );
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.tg_evt_permission_drop()
RETURNS event_trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM pg_event_trigger_dropped_objects() LOOP
    IF r.schema_name IS DISTINCT FROM 'public' THEN CONTINUE; END IF;
    IF r.object_type NOT IN ('policy','function','trigger') THEN CONTINUE; END IF;
    PERFORM public._record_permission_change(
      'DROP ' || upper(r.object_type), r.object_type, r.object_identity,
      jsonb_build_object('schema', r.schema_name)
    );
  END LOOP;
END $$;

DROP EVENT TRIGGER IF EXISTS evt_permission_change;
CREATE EVENT TRIGGER evt_permission_change ON ddl_command_end
  EXECUTE FUNCTION public.tg_evt_permission_change();

DROP EVENT TRIGGER IF EXISTS evt_permission_drop;
CREATE EVENT TRIGGER evt_permission_drop ON sql_drop
  EXECUTE FUNCTION public.tg_evt_permission_drop();