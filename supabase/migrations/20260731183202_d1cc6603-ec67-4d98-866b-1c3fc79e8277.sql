-- Asset verifications: scope providers to their own buildings
DROP POLICY IF EXISTS "asset operators manage verifications" ON public.asset_verifications;

CREATE POLICY "asset operators manage verifications"
ON public.asset_verifications FOR ALL TO authenticated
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

CREATE POLICY "provider manages own residence verifications"
ON public.asset_verifications FOR ALL TO authenticated
USING (
  has_role(auth.uid(), 'accommodation_provider'::app_role)
  AND EXISTS (
    SELECT 1 FROM public.allocations a
    WHERE a.id = asset_verifications.allocation_id
      AND public.owns_room(a.room_id)
  )
)
WITH CHECK (
  has_role(auth.uid(), 'accommodation_provider'::app_role)
  AND EXISTS (
    SELECT 1 FROM public.allocations a
    WHERE a.id = asset_verifications.allocation_id
      AND public.owns_room(a.room_id)
  )
);

-- Invoices: providers only see invoices for residences they own
DROP POLICY IF EXISTS "invoices_staff_select" ON public.invoices;

CREATE POLICY "invoices_staff_select"
ON public.invoices FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'super_admin'::app_role)
  OR has_role(auth.uid(), 'campus_admin'::app_role)
  OR has_role(auth.uid(), 'manager'::app_role)
  OR has_role(auth.uid(), 'university_staff'::app_role)
  OR has_role(auth.uid(), 'finance_officer'::app_role)
);

CREATE POLICY "provider reads own residence invoices"
ON public.invoices FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'accommodation_provider'::app_role)
  AND public.owns_accommodation(accommodation_id)
);