CREATE OR REPLACE FUNCTION public.can_view_job_message(_context text)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _id uuid;
  _acc uuid;
BEGIN
  IF _context IS NULL OR _context NOT LIKE 'maintenance:%' THEN
    RETURN false;
  END IF;
  BEGIN
    _id := split_part(_context, ':', 2)::uuid;
  EXCEPTION WHEN others THEN
    RETURN false;
  END;
  SELECT r.accommodation_id INTO _acc FROM public.maintenance_requests r WHERE r.id = _id;
  IF _acc IS NULL AND NOT EXISTS (SELECT 1 FROM public.maintenance_requests r WHERE r.id = _id) THEN
    RETURN false;
  END IF;
  RETURN public.is_maintenance_staff(auth.uid())
      OR (_acc IS NOT NULL AND public.owns_accommodation(_acc));
END;
$function$;