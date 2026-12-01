REVOKE ALL ON FUNCTION public.is_verified_provider() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_verified_provider() TO authenticated, service_role;