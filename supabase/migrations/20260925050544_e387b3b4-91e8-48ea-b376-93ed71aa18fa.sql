REVOKE EXECUTE ON FUNCTION public.tg_mjd_before() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tg_mjd_after() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_job_contractor(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_job_payer(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.job_doc_folder_access(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_job_contractor(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_job_payer(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.job_doc_folder_access(text, text) TO authenticated;