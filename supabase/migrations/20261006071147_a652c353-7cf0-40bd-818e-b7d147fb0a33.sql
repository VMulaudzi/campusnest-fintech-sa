-- Trigger functions execute through their triggers and must never be remotely callable.
DO $block$
DECLARE fn regprocedure;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND p.prorettype = 'trigger'::regtype
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
  END LOOP;
END
$block$;

-- Helper and privileged routines are reached through policies, triggers, or trusted server work.
-- Revoke anonymous calls unless a workflow explicitly needs to start before sign-in.
DO $block$
DECLARE fn regprocedure;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', fn);
  END LOOP;
END
$block$;

-- Explicitly public, input-limited flows used before authentication.
GRANT EXECUTE ON FUNCTION public.accommodation_is_accredited(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_accommodations() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.login_attempt_status(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_login_attempt(text,boolean,text,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_referral_click(text,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_new_institution(text,text,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provider_get_maintenance_request(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provider_acknowledge_maintenance_request(uuid,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provider_add_maintenance_photos(uuid,text[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provider_complete_maintenance_request(uuid,text,text,numeric) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provider_update_maintenance_status(uuid,text,text,text,numeric) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provider_submit_quote(uuid,numeric,text,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provider_submit_quote(uuid,numeric,text,text,numeric,numeric) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provider_submit_invoice(uuid,text,numeric,numeric,text,text,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provider_submit_invoice(uuid,text,numeric,numeric,text,text,text,numeric,numeric) TO anon, authenticated;

-- Anonymous callers do not need these internal/reseller/university routines.
REVOKE EXECUTE ON FUNCTION public.can_manage_university(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.current_reseller_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.decide_maintenance_quote(uuid,boolean,text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_reseller() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.log_residence_photo_access(uuid,integer,boolean,text,text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.purge_rate_limit_events() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reseller_ledger() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reseller_owns_accommodation(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reseller_referral_analytics() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.student_linked_to_merchant(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.university_applications(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.university_credit_summary() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.university_decide_application(uuid,text,text) FROM PUBLIC, anon;

-- Funding categories are operational configuration, not a universal signed-in catalogue.
DROP POLICY IF EXISTS "Signed-in users can read funding categories" ON public.pay_funding_categories;
CREATE POLICY "Relevant roles read funding categories"
ON public.pay_funding_categories
FOR SELECT TO authenticated
USING (
  public.is_pay_operator()
  OR (funder_id IS NOT NULL AND public.owns_funder(funder_id))
  OR public.has_role(auth.uid(), 'university_staff'::app_role)
  OR public.has_role(auth.uid(), 'university_approver'::app_role)
  OR public.has_role(auth.uid(), 'accommodation_provider'::app_role)
);

-- Maintenance photo uploads must have an authenticated owner as well as a valid open job token.
DROP POLICY IF EXISTS "provider_token_upload_maintenance_photos" ON storage.objects;
CREATE POLICY "signed in job parties upload maintenance photos"
ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'maintenance-photos'
  AND owner_id = auth.uid()::text
  AND (storage.foldername(name))[1] = 'provider'
  AND EXISTS (
    SELECT 1
    FROM public.maintenance_requests r
    WHERE r.completion_token IS NOT NULL
      AND r.completion_token::text = (storage.foldername(objects.name))[2]
      AND r.status IN ('open'::maintenance_status, 'assigned'::maintenance_status, 'in_progress'::maintenance_status, 'awaiting_parts'::maintenance_status)
      AND (
        public.is_assigned_contractor(r.assigned_provider_id)
        OR public.is_job_payer(r.id)
        OR public.is_maintenance_staff(auth.uid())
      )
  )
);

-- Campus and university names are intentional public directory data used by pre-sign-in application forms.
-- Their public read-only policies remain unchanged; neither table contains student records.