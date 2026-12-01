CREATE OR REPLACE FUNCTION public.tg_log_role_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _actor uuid := auth.uid();
  _actor_email text;
  _target uuid;
BEGIN
  SELECT email INTO _actor_email FROM auth.users WHERE id = _actor;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.access_audit_log (event_type, actor_user_id, actor_email, target_user_id, role, details)
    VALUES ('role_granted', _actor, _actor_email, NEW.user_id, NEW.role::text, jsonb_build_object('role_id', NEW.id));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    -- The user row may already be gone (account deletion cascades into user_roles).
    -- Keep the audit entry but drop the dangling FK reference in that case.
    SELECT id INTO _target FROM auth.users WHERE id = OLD.user_id;
    INSERT INTO public.access_audit_log (event_type, actor_user_id, actor_email, target_user_id, role, details)
    VALUES ('role_revoked', _actor, _actor_email, _target, OLD.role::text,
            jsonb_build_object('role_id', OLD.id, 'target_user_id', OLD.user_id, 'target_deleted', _target IS NULL));
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$function$;