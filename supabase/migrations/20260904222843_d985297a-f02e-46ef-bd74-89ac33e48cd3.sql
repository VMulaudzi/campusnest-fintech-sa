GRANT SELECT, INSERT, UPDATE, DELETE ON public.universities TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employer_orgs TO authenticated;
GRANT ALL ON public.universities TO service_role;
GRANT ALL ON public.employer_orgs TO service_role;