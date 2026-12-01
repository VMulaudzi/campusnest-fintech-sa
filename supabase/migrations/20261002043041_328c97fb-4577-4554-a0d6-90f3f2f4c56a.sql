CREATE OR REPLACE FUNCTION public.get_maintenance_accommodation_options()
 RETURNS TABLE(id uuid, name text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT a.id, a.name FROM public.accommodations a
  WHERE auth.uid() IS NOT NULL AND (
     public.is_portfolio_admin()
     OR public.owns_accommodation(a.id)
     OR public.can_view_building(a.id)
     OR public.staff_sees_accommodation(a.id))
  ORDER BY a.name;
$$;
REVOKE ALL ON FUNCTION public.get_maintenance_accommodation_options() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_maintenance_accommodation_options() TO authenticated, service_role;