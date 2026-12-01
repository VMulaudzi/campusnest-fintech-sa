REVOKE ALL ON FUNCTION public.tg_admin_invitation_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_allocation_sync_application() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_application_status_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_evt_permission_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_evt_permission_drop() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS provider_apps_insert_any ON public.provider_applications;
CREATE POLICY provider_apps_insert_anon ON public.provider_applications
  FOR INSERT TO anon WITH CHECK (user_id IS NULL);
CREATE POLICY provider_apps_insert_self ON public.provider_applications
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS provider_apps_staff_update ON public.provider_applications;
CREATE POLICY provider_apps_staff_update ON public.provider_applications
  FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'campus_admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role) OR has_role(auth.uid(), 'campus_admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role));

DROP POLICY IF EXISTS acc_search_insert_any ON public.accommodation_search_requests;
CREATE POLICY acc_search_insert_anon ON public.accommodation_search_requests
  FOR INSERT TO anon WITH CHECK (user_id IS NULL);
CREATE POLICY acc_search_insert_self ON public.accommodation_search_requests
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());