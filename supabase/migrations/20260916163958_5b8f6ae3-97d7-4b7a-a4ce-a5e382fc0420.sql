CREATE OR REPLACE FUNCTION public.is_maintenance_staff(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT public.has_role(_user_id, 'super_admin')
      OR public.has_role(_user_id, 'campus_admin')
      OR public.has_role(_user_id, 'manager')
      OR public.has_role(_user_id, 'university_staff')
$function$;

REVOKE EXECUTE ON FUNCTION public.is_maintenance_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_maintenance_staff(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "cost items manageable by operators and residence owners" ON public.maintenance_cost_items;
CREATE POLICY "cost items manageable by staff and residence owners"
ON public.maintenance_cost_items
FOR ALL
TO authenticated
USING (
  public.is_maintenance_staff(auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.maintenance_requests m
    WHERE m.id = maintenance_cost_items.request_id
      AND public.provider_finance_accommodation(m.accommodation_id)
  )
)
WITH CHECK (
  public.is_maintenance_staff(auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.maintenance_requests m
    WHERE m.id = maintenance_cost_items.request_id
      AND public.provider_finance_accommodation(m.accommodation_id)
  )
);

DROP POLICY IF EXISTS "provider invoices manageable by operators and residence owners" ON public.provider_invoices;
CREATE POLICY "provider invoices manageable by staff and residence owners"
ON public.provider_invoices
FOR ALL
TO authenticated
USING (
  public.is_maintenance_staff(auth.uid())
  OR public.provider_finance_accommodation(accommodation_id)
)
WITH CHECK (
  public.is_maintenance_staff(auth.uid())
  OR public.provider_finance_accommodation(accommodation_id)
);