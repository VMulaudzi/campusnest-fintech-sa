GRANT SELECT ON public.nexus_audit_log TO authenticated;
GRANT ALL ON public.nexus_audit_log TO service_role;
REVOKE INSERT, UPDATE, DELETE ON public.nexus_audit_log FROM authenticated, anon;