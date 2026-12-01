-- 1. Maintenance: remove free-text reporter_contact based visibility
DROP POLICY IF EXISTS "own reported maintenance visible to reporter" ON public.maintenance_requests;

CREATE POLICY "own reported maintenance visible to allocated reporter"
ON public.maintenance_requests
FOR SELECT
TO authenticated
USING (
  reporter_contact IS NOT NULL
  AND lower(reporter_contact) = lower(public._actor_email())
  AND public.student_can_see_maintenance(room_id, accommodation_id)
);

-- 2. Employer orgs: hide contact PII from the general authenticated audience
REVOKE SELECT ON public.employer_orgs FROM authenticated;
GRANT SELECT (id, name, sector, website, owner_user_id, is_verified, created_at, updated_at)
  ON public.employer_orgs TO authenticated;
GRANT ALL ON public.employer_orgs TO service_role;

CREATE OR REPLACE FUNCTION public.employer_org_contact(_employer_id uuid)
RETURNS TABLE (contact_email text, contact_phone text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT e.contact_email, e.contact_phone
  FROM public.employer_orgs e
  WHERE e.id = _employer_id
    AND (
      e.owner_user_id = auth.uid()
      OR public.has_role(auth.uid(), 'super_admin'::app_role)
      OR public.has_role(auth.uid(), 'finance_officer'::app_role)
      OR EXISTS (
        SELECT 1
        FROM public.opportunity_applications oa
        JOIN public.opportunities o ON o.id = oa.opportunity_id
        WHERE o.employer_id = e.id
          AND oa.user_id = auth.uid()
      )
    )
$$;

REVOKE ALL ON FUNCTION public.employer_org_contact(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.employer_org_contact(uuid) TO authenticated, service_role;