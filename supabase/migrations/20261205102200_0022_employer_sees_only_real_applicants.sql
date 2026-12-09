DROP POLICY IF EXISTS "employers read applicant profiles" ON public.student_profiles;
CREATE POLICY "employers read applicant profiles"
ON public.student_profiles FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.opportunity_applications a
  JOIN public.opportunities o ON o.id = a.opportunity_id
  WHERE a.user_id = student_profiles.user_id
    AND o.posted_by = auth.uid()
    AND a.status IN ('applied','interview','offer','rejected')
));

DROP POLICY IF EXISTS opp_apps_employer_read ON public.opportunity_applications;
CREATE POLICY opp_apps_employer_read
ON public.opportunity_applications FOR SELECT TO authenticated
USING (
  status IN ('applied','interview','offer','rejected')
  AND EXISTS (
    SELECT 1 FROM public.opportunities o
    WHERE o.id = opportunity_applications.opportunity_id AND o.posted_by = auth.uid()
  )
);