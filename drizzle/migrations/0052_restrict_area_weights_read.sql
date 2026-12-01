DROP POLICY IF EXISTS "signed-in users read area weights" ON public.accreditation_area_weights;
CREATE POLICY "accreditation staff read area weights"
ON public.accreditation_area_weights
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'grow_link_admin'::app_role)
  OR public.has_role(auth.uid(), 'university_staff'::app_role)
  OR public.has_role(auth.uid(), 'university_approver'::app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::app_role)
);