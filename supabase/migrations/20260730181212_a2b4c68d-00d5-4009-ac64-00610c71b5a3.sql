GRANT DELETE ON public.opportunities TO authenticated;

DROP POLICY IF EXISTS opps_employer_delete ON public.opportunities;
CREATE POLICY opps_employer_delete ON public.opportunities
FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(), 'employer'::public.app_role)
  AND posted_by = auth.uid()
  AND employer_id IS NOT NULL
  AND public.owns_employer_org(employer_id)
);