REVOKE EXECUTE ON FUNCTION public.list_public_accommodations() FROM anon;
REVOKE ALL ON public.accommodations_public FROM anon;
GRANT EXECUTE ON FUNCTION public.list_public_accommodations() TO authenticated, service_role;
GRANT SELECT ON public.accommodations_public TO authenticated, service_role;