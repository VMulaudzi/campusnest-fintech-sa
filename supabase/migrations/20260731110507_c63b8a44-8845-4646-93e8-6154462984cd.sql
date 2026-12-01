-- Providers must be scoped to their own residences for maintenance
DROP POLICY IF EXISTS "maintenance operators manage requests" ON public.maintenance_requests;
DROP POLICY IF EXISTS "maintenance operators view requests" ON public.maintenance_requests;

CREATE POLICY "maintenance operators manage requests"
ON public.maintenance_requests
FOR ALL
TO authenticated
USING (
  has_role(auth.uid(), 'super_admin'::app_role)
  OR has_role(auth.uid(), 'campus_admin'::app_role)
  OR has_role(auth.uid(), 'manager'::app_role)
  OR has_role(auth.uid(), 'university_staff'::app_role)
)
WITH CHECK (
  has_role(auth.uid(), 'super_admin'::app_role)
  OR has_role(auth.uid(), 'campus_admin'::app_role)
  OR has_role(auth.uid(), 'manager'::app_role)
  OR has_role(auth.uid(), 'university_staff'::app_role)
);

CREATE POLICY "maintenance operators view requests"
ON public.maintenance_requests
FOR SELECT
TO authenticated
USING (
  has_role(auth.uid(), 'super_admin'::app_role)
  OR has_role(auth.uid(), 'campus_admin'::app_role)
  OR has_role(auth.uid(), 'manager'::app_role)
  OR has_role(auth.uid(), 'university_staff'::app_role)
  OR has_role(auth.uid(), 'finance_officer'::app_role)
);

-- Provider access is limited to residences they own
CREATE POLICY "owner manages own maintenance"
ON public.maintenance_requests
FOR ALL
TO authenticated
USING (
  has_role(auth.uid(), 'accommodation_provider'::app_role)
  AND owns_accommodation(accommodation_id)
)
WITH CHECK (
  has_role(auth.uid(), 'accommodation_provider'::app_role)
  AND owns_accommodation(accommodation_id)
);