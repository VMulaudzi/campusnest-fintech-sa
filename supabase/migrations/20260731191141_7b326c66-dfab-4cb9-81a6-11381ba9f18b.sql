ALTER TABLE public.maintenance_requests
  ADD COLUMN IF NOT EXISTS provider_acknowledged_at timestamptz,
  ADD COLUMN IF NOT EXISTS provider_accepted_by text;

CREATE OR REPLACE FUNCTION public.provider_acknowledge_maintenance_request(_token uuid, _accepted_by text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _id uuid;
BEGIN
  UPDATE public.maintenance_requests
     SET provider_acknowledged_at = COALESCE(provider_acknowledged_at, now()),
         provider_accepted_by = COALESCE(NULLIF(btrim(_accepted_by), ''), provider_accepted_by),
         status = CASE
                    WHEN status IN ('open'::maintenance_status, 'assigned'::maintenance_status)
                    THEN 'in_progress'::maintenance_status
                    ELSE status
                  END,
         updated_at = now()
   WHERE completion_token = _token
     AND status NOT IN ('cancelled'::maintenance_status, 'completed'::maintenance_status, 'paid'::maintenance_status)
  RETURNING id INTO _id;

  IF _id IS NULL THEN
    RAISE EXCEPTION 'Invalid or expired job link';
  END IF;
  RETURN _id;
END; $function$;

REVOKE ALL ON FUNCTION public.provider_acknowledge_maintenance_request(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provider_acknowledge_maintenance_request(uuid, text) TO anon, authenticated, service_role;