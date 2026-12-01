CREATE OR REPLACE FUNCTION public.tg_provider_access_revocation_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_owner uuid;
  v_body text;
BEGIN
  SELECT COALESCE(NEW.accommodation_name, a.name, 'a residence'), a.owner_user_id
    INTO v_name, v_owner
  FROM public.accommodations a
  WHERE a.id = NEW.accommodation_id;

  IF v_name IS NULL THEN
    v_name := COALESCE(NEW.accommodation_name, 'a residence');
  END IF;

  v_body := 'Access to ' || v_name || ' was removed'
    || COALESCE(' by ' || NEW.actor_email, '')
    || '. Reason: ' || NEW.reason;

  -- Provider who lost access
  IF NEW.previous_owner_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, category, event_type, title, body, link, metadata)
    VALUES (
      NEW.previous_owner_user_id,
      'access',
      'provider_access_revoked',
      'Your access to ' || v_name || ' was removed',
      v_body,
      '/admin/provider-dashboard',
      jsonb_build_object('accommodation_id', NEW.accommodation_id, 'revocation_id', NEW.id, 'role', 'previous_owner')
    );
  END IF;

  -- Current residence owner (if different from the removed provider and the actor)
  IF v_owner IS NOT NULL
     AND v_owner IS DISTINCT FROM NEW.previous_owner_user_id
     AND v_owner IS DISTINCT FROM NEW.actor_user_id THEN
    INSERT INTO public.notifications (user_id, category, event_type, title, body, link, metadata)
    VALUES (
      v_owner,
      'access',
      'provider_access_revoked',
      'Provider access removed on ' || v_name,
      COALESCE(NEW.previous_owner_label || ' lost access. ', '') || v_body,
      '/admin/provider-links',
      jsonb_build_object('accommodation_id', NEW.accommodation_id, 'revocation_id', NEW.id, 'role', 'owner')
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_provider_access_revocation_notify ON public.provider_access_revocations;
CREATE TRIGGER trg_provider_access_revocation_notify
AFTER INSERT ON public.provider_access_revocations
FOR EACH ROW EXECUTE FUNCTION public.tg_provider_access_revocation_notify();

REVOKE ALL ON FUNCTION public.tg_provider_access_revocation_notify() FROM PUBLIC, anon, authenticated;