
CREATE TABLE public.access_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL CHECK (event_type IN ('denied_view','denied_write','role_granted','role_revoked')),
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email text,
  target_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  module text,
  role text,
  path text,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX access_audit_log_created_at_idx ON public.access_audit_log (created_at DESC);
CREATE INDEX access_audit_log_event_type_idx ON public.access_audit_log (event_type);
CREATE INDEX access_audit_log_actor_idx ON public.access_audit_log (actor_user_id);

GRANT SELECT, INSERT ON public.access_audit_log TO authenticated;
GRANT ALL ON public.access_audit_log TO service_role;

ALTER TABLE public.access_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins can view audit log"
  ON public.access_audit_log FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Users can log their own access-denied events"
  ON public.access_audit_log FOR INSERT
  TO authenticated
  WITH CHECK (
    actor_user_id = auth.uid()
    AND event_type IN ('denied_view','denied_write')
  );

CREATE POLICY "Super admins can insert any audit event"
  ON public.access_audit_log FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

-- Trigger to log role changes
CREATE OR REPLACE FUNCTION public.tg_log_role_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor uuid := auth.uid();
  _actor_email text;
BEGIN
  SELECT email INTO _actor_email FROM auth.users WHERE id = _actor;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.access_audit_log (event_type, actor_user_id, actor_email, target_user_id, role, details)
    VALUES ('role_granted', _actor, _actor_email, NEW.user_id, NEW.role::text, jsonb_build_object('role_id', NEW.id));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.access_audit_log (event_type, actor_user_id, actor_email, target_user_id, role, details)
    VALUES ('role_revoked', _actor, _actor_email, OLD.user_id, OLD.role::text, jsonb_build_object('role_id', OLD.id));
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER user_roles_audit_log
AFTER INSERT OR DELETE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.tg_log_role_change();
