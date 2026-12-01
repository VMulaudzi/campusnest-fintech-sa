DROP POLICY IF EXISTS "auth read funders" ON public.funders;
DROP POLICY IF EXISTS "super admins read funders" ON public.funders;
CREATE POLICY "super admins read funders"
  ON public.funders FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "maintenance staff read providers" ON public.service_providers;
CREATE POLICY "maintenance staff read providers"
  ON public.service_providers FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'campus_admin')
    OR public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'university_staff')
  );

DROP POLICY IF EXISTS "maintenance reporters read accommodation names" ON public.accommodations;
CREATE POLICY "maintenance reporters read accommodation names"
  ON public.accommodations FOR SELECT
  TO authenticated
  USING (true);