CREATE OR REPLACE FUNCTION public.tg_contact_request_touch()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_contact_request_touch() FROM anon, authenticated, PUBLIC;