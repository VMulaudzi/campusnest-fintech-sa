REVOKE ALL ON FUNCTION public.can_view_building(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_view_building_student(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.provider_finance_accommodation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_building(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_view_building_student(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.provider_finance_accommodation(uuid) TO authenticated, service_role;