CREATE TABLE IF NOT EXISTS public.admin_invitation_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id uuid REFERENCES public.admin_invitations(id) ON DELETE SET NULL,
  invitee_email text NOT NULL,
  roles public.app_role[] NOT NULL DEFAULT '{}',
  action text NOT NULL,
  summary text NOT NULL,
  actor_user_id uuid,
  actor_email text,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.admin_invitation_audit TO authenticated;
GRANT ALL ON public.admin_invitation_audit TO service_role;

ALTER TABLE public.admin_invitation_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super admins read invitation audit" ON public.admin_invitation_audit;
CREATE POLICY "Super admins read invitation audit"
  ON public.admin_invitation_audit FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

CREATE INDEX IF NOT EXISTS admin_invitation_audit_created_idx
  ON public.admin_invitation_audit (created_at DESC);

CREATE OR REPLACE FUNCTION public.tg_admin_invitation_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _actor uuid := auth.uid();
  _email text := public._actor_email();
  _action text;
  _summary text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.admin_invitation_audit
      (invitation_id, invitee_email, roles, action, summary, actor_user_id, actor_email, new_value)
    VALUES (NEW.id, NEW.email, NEW.roles, 'sent',
      'Invitation sent to ' || NEW.email || ' with access: ' || array_to_string(NEW.roles, ', '),
      COALESCE(_actor, NEW.invited_by), COALESCE(_email, NEW.invited_email),
      jsonb_build_object('roles', NEW.roles, 'preset_key', NEW.preset_key, 'note', NEW.note,
                         'status', NEW.status, 'expires_at', NEW.expires_at));
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    _action := NEW.status;
    _summary := CASE NEW.status
      WHEN 'accepted' THEN 'Invitation accepted by ' || NEW.email || ' — roles granted: ' || array_to_string(NEW.roles, ', ')
      WHEN 'revoked' THEN 'Invitation to ' || NEW.email || ' revoked'
      ELSE 'Invitation to ' || NEW.email || ' changed to ' || NEW.status
    END;
  ELSIF NEW.roles IS DISTINCT FROM OLD.roles OR COALESCE(NEW.note,'') IS DISTINCT FROM COALESCE(OLD.note,'') THEN
    _action := 'edited';
    _summary := 'Invitation to ' || NEW.email || ' updated';
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.admin_invitation_audit
    (invitation_id, invitee_email, roles, action, summary, actor_user_id, actor_email, old_value, new_value)
  VALUES (NEW.id, NEW.email, NEW.roles, _action, _summary,
    COALESCE(_actor, NEW.accepted_by), _email,
    jsonb_build_object('status', OLD.status, 'roles', OLD.roles, 'note', OLD.note),
    jsonb_build_object('status', NEW.status, 'roles', NEW.roles, 'note', NEW.note,
                       'accepted_at', NEW.accepted_at, 'revoked_at', NEW.revoked_at));
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS trg_admin_invitation_audit ON public.admin_invitations;
CREATE TRIGGER trg_admin_invitation_audit
AFTER INSERT OR UPDATE ON public.admin_invitations
FOR EACH ROW EXECUTE FUNCTION public.tg_admin_invitation_audit();