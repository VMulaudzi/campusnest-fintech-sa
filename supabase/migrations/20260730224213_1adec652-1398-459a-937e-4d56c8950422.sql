CREATE TABLE public.admin_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  roles public.app_role[] NOT NULL DEFAULT '{}',
  preset_key text,
  note text,
  status text NOT NULL DEFAULT 'pending',
  invited_by uuid,
  invited_email text,
  accepted_by uuid,
  accepted_at timestamptz,
  revoked_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_invitations TO authenticated;
GRANT ALL ON public.admin_invitations TO service_role;

ALTER TABLE public.admin_invitations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins manage invitations"
ON public.admin_invitations FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE UNIQUE INDEX admin_invitations_pending_email_idx
  ON public.admin_invitations (lower(email)) WHERE status = 'pending';

CREATE TRIGGER admin_invitations_set_updated_at
BEFORE UPDATE ON public.admin_invitations
FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Grant invited roles when the invited person signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _requested text := lower(coalesce(NEW.raw_user_meta_data->>'role_requested',''));
  _role public.app_role;
  _inv record;
  _r public.app_role;
BEGIN
  INSERT INTO public.profiles (id, full_name, email, organization_name, role_requested)
  VALUES (
    NEW.id,
    NULLIF(NEW.raw_user_meta_data->>'full_name', ''),
    NEW.email,
    NULLIF(NEW.raw_user_meta_data->>'organization_name', ''),
    NULLIF(_requested, '')
  )
  ON CONFLICT (id) DO UPDATE
    SET full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        email = COALESCE(EXCLUDED.email, public.profiles.email),
        organization_name = COALESCE(EXCLUDED.organization_name, public.profiles.organization_name),
        role_requested = COALESCE(EXCLUDED.role_requested, public.profiles.role_requested);

  _role := CASE _requested
    WHEN 'student' THEN 'student'::public.app_role
    WHEN 'funder' THEN 'funder'::public.app_role
    WHEN 'university' THEN 'university_staff'::public.app_role
    WHEN 'university_staff' THEN 'university_staff'::public.app_role
    WHEN 'provider' THEN 'accommodation_provider'::public.app_role
    WHEN 'accommodation_provider' THEN 'accommodation_provider'::public.app_role
    ELSE NULL
  END;

  IF _role IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, _role)
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  SELECT * INTO _inv FROM public.admin_invitations
   WHERE lower(email) = lower(COALESCE(NEW.email, ''))
     AND status = 'pending'
     AND expires_at > now()
   ORDER BY created_at DESC LIMIT 1;

  IF _inv.id IS NOT NULL THEN
    FOREACH _r IN ARRAY _inv.roles LOOP
      INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, _r)
      ON CONFLICT (user_id, role) DO NOTHING;
    END LOOP;
    UPDATE public.admin_invitations
       SET status = 'accepted', accepted_at = now(), accepted_by = NEW.id
     WHERE id = _inv.id;
  END IF;

  RETURN NEW;
END;
$function$;