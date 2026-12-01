REVOKE ALL ON FUNCTION public.current_contractor_id() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.current_contractor_id() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_assigned_contractor(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_assigned_contractor(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.contractor_my_jobs() FROM anon;
REVOKE ALL ON FUNCTION public.contractor_confirm_visit(uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public.contractor_update_job_status(uuid, text, text, text) FROM anon;