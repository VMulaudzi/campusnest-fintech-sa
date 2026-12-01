REVOKE ALL ON FUNCTION public.staff_scope_university(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.staff_scope_university(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.staff_scope_university(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_scope_university(uuid) TO service_role;