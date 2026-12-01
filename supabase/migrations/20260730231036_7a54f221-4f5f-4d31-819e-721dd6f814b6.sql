-- Restrict which roles an invitation may carry
ALTER TABLE public.admin_invitations
  DROP CONSTRAINT IF EXISTS admin_invitations_roles_valid;
ALTER TABLE public.admin_invitations
  ADD CONSTRAINT admin_invitations_roles_valid CHECK (
    array_length(roles, 1) >= 1
    AND roles <@ ARRAY[
      'super_admin','manager','campus_admin','finance_officer',
      'university_staff','accommodation_provider','funder','employer'
    ]::public.app_role[]
  );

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

  -- Self-service signup may only ever pick a non-privileged persona.
  -- Anything else (manager, campus_admin, finance_officer, super_admin, employer)
  -- is recorded as a request on the profile and must be granted by a super admin.
  _role := CASE _requested
    WHEN 'student' THEN 'student'::public.app_role
    WHEN 'graduate' THEN 'student'::public.app_role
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

  -- An invitation is authoritative: it overrides whatever the user self-selected.
  SELECT * INTO _inv FROM public.admin_invitations
   WHERE lower(email) = lower(COALESCE(NEW.email, ''))
     AND status = 'pending'
     AND expires_at > now()
     AND array_length(roles, 1) >= 1
   ORDER BY created_at DESC LIMIT 1;

  IF _inv.id IS NOT NULL THEN
    -- Drop any self-selected console role that the invitation did not grant.
    DELETE FROM public.user_roles ur
     WHERE ur.user_id = NEW.id
       AND ur.role <> ALL (_inv.roles)
       AND ur.role <> 'student'::public.app_role;

    FOREACH _r IN ARRAY _inv.roles LOOP
      INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, _r)
      ON CONFLICT (user_id, role) DO NOTHING;
    END LOOP;

    UPDATE public.admin_invitations
       SET status = 'accepted', accepted_at = now(), accepted_by = NEW.id
     WHERE id = _inv.id;

    -- Any other pending invite for this address is now stale.
    UPDATE public.admin_invitations
       SET status = 'revoked', revoked_at = now()
     WHERE lower(email) = lower(COALESCE(NEW.email, ''))
       AND status = 'pending'
       AND id <> _inv.id;
  END IF;

  RETURN NEW;
END;
$function$;