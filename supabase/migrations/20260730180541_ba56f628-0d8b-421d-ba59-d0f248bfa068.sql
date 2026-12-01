-- Helper: does this user own the given employer org (and is it verified)?
CREATE OR REPLACE FUNCTION public.owns_employer_org(_employer_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.employer_orgs e
    WHERE e.id = _employer_id AND e.owner_user_id = auth.uid()
  )
$$;

CREATE OR REPLACE FUNCTION public.employer_org_verified(_employer_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE((SELECT e.is_verified FROM public.employer_orgs e WHERE e.id = _employer_id), false)
$$;

REVOKE EXECUTE ON FUNCTION public.owns_employer_org(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.employer_org_verified(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_employer_org(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.employer_org_verified(uuid) TO authenticated;

DROP POLICY IF EXISTS opps_poster_write ON public.opportunities;
DROP POLICY IF EXISTS opps_poster_update ON public.opportunities;

CREATE POLICY opps_employer_insert ON public.opportunities
FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'employer')
  AND posted_by = auth.uid()
  AND source = 'employer'::opportunity_source
  AND employer_id IS NOT NULL
  AND public.owns_employer_org(employer_id)
  AND (is_active = false OR public.employer_org_verified(employer_id))
);

CREATE POLICY opps_employer_update ON public.opportunities
FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'employer')
  AND posted_by = auth.uid()
  AND employer_id IS NOT NULL
  AND public.owns_employer_org(employer_id)
)
WITH CHECK (
  public.has_role(auth.uid(), 'employer')
  AND posted_by = auth.uid()
  AND employer_id IS NOT NULL
  AND public.owns_employer_org(employer_id)
  AND (is_active = false OR public.employer_org_verified(employer_id))
);