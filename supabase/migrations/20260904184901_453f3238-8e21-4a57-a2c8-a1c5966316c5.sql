DROP POLICY IF EXISTS "provider_apps_staff_select" ON public.provider_applications;

CREATE POLICY "provider_apps_staff_select"
ON public.provider_applications
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'manager'::app_role)
  OR (
    (public.has_role(auth.uid(), 'university_staff'::app_role)
     OR public.has_role(auth.uid(), 'campus_admin'::app_role))
    AND EXISTS (
      SELECT 1 FROM public.campuses c
      WHERE c.id = provider_applications.campus_id
        AND public.staff_scope_university(c.university_id)
    )
  )
);