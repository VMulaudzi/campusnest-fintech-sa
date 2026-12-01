DROP VIEW IF EXISTS public.maintenance_accommodation_options;

CREATE OR REPLACE FUNCTION public.get_maintenance_accommodation_options()
RETURNS TABLE(id uuid, name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT a.id, a.name
  FROM public.accommodations a
  ORDER BY a.name;
$function$;

REVOKE ALL ON FUNCTION public.get_maintenance_accommodation_options() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_maintenance_accommodation_options() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_maintenance_accommodation_options() TO service_role;