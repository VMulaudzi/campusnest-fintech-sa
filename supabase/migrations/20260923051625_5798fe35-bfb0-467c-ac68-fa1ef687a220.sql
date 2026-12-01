CREATE OR REPLACE FUNCTION public.my_maintenance_buildings()
RETURNS TABLE(id uuid, name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT a.id, a.name
  FROM public.accommodations a
  WHERE public.is_portfolio_admin()
     OR public.owns_accommodation(a.id)
     OR public.can_view_building(a.id)
     OR public.staff_sees_accommodation(a.id)
  ORDER BY a.name
$$;

REVOKE ALL ON FUNCTION public.my_maintenance_buildings() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_maintenance_buildings() TO authenticated, service_role;