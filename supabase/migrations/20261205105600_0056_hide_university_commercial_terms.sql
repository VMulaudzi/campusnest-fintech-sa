REVOKE SELECT ON public.universities FROM anon, authenticated;
GRANT SELECT (id, name, short_code, province, institution_type, website, created_at, updated_at, verified)
  ON public.universities TO anon, authenticated;
COMMENT ON TABLE public.universities IS
  'Public columns are readable by everyone; commercial terms (credit_share_*, billing_mode, management_fee_percent, submitted_by) are column-restricted — read them through university_commercial_terms() or management_fee_overview().';

CREATE OR REPLACE FUNCTION public.university_commercial_terms()
RETURNS TABLE (university_id uuid, credit_share_percent numeric, credit_share_notes text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.id, u.credit_share_percent, u.credit_share_notes
    FROM public.universities u
   WHERE public.has_role(auth.uid(), 'super_admin'::public.app_role)
      OR public.has_role(auth.uid(), 'grow_link_admin'::public.app_role)
      OR public.has_role(auth.uid(), 'finance_officer'::public.app_role)
      OR public.can_manage_university(u.id)
$$;
REVOKE ALL ON FUNCTION public.university_commercial_terms() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.university_commercial_terms() TO authenticated, service_role;