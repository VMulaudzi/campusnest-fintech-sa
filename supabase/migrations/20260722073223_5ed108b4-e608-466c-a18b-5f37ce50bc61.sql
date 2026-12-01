
-- 1. Remove the auto-first-signup admin trigger (privilege escalation risk).
DROP TRIGGER IF EXISTS grant_first_user_admin_trg ON auth.users;
DROP TRIGGER IF EXISTS grant_first_user_admin ON auth.users;
DROP TRIGGER IF EXISTS on_auth_user_created_grant_admin ON auth.users;
DROP FUNCTION IF EXISTS public.grant_first_user_admin();

-- 2. Tighten scorecard SELECT to super_admin only.
DROP POLICY IF EXISTS "scorecards readable by authed" ON public.accreditation_scorecards;
CREATE POLICY "scorecards readable by super_admin" ON public.accreditation_scorecards
  FOR SELECT TO authenticated USING (has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "sections readable by authed" ON public.accreditation_scorecard_sections;
CREATE POLICY "sections readable by super_admin" ON public.accreditation_scorecard_sections
  FOR SELECT TO authenticated USING (has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "criteria readable by authed" ON public.accreditation_scorecard_criteria;
CREATE POLICY "criteria readable by super_admin" ON public.accreditation_scorecard_criteria
  FOR SELECT TO authenticated USING (has_role(auth.uid(), 'super_admin'::app_role));

-- 3. Tighten accreditation_scores SELECT to super_admin only.
DROP POLICY IF EXISTS accreditation_scores_read ON public.accreditation_scores;
CREATE POLICY accreditation_scores_read ON public.accreditation_scores
  FOR SELECT TO authenticated USING (has_role(auth.uid(), 'super_admin'::app_role));

-- 4. Replace overly permissive USING(true)/WITH CHECK(true) ALL policies with super_admin gate.
DROP POLICY IF EXISTS "auth all" ON public.accreditation_applications;
CREATE POLICY "super_admin manages applications" ON public.accreditation_applications
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "auth all" ON public.accreditation_checklist_items;
CREATE POLICY "super_admin manages checklist" ON public.accreditation_checklist_items
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "auth all" ON public.accreditation_documents;
CREATE POLICY "super_admin manages documents" ON public.accreditation_documents
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "auth all" ON public.accreditation_inspections;
CREATE POLICY "super_admin manages inspections" ON public.accreditation_inspections
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "auth all" ON public.accreditation_requirements;
CREATE POLICY "super_admin manages requirements" ON public.accreditation_requirements
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

-- 5. Tighten contact_requests INSERT WITH CHECK (non-trivial validation).
DROP POLICY IF EXISTS "anyone can submit contact" ON public.contact_requests;
CREATE POLICY "anyone can submit contact" ON public.contact_requests
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    char_length(name) BETWEEN 1 AND 200
    AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    AND char_length(email) <= 320
    AND (message IS NULL OR char_length(message) <= 5000)
  );

-- 6. Lock down SECURITY DEFINER function EXECUTE privileges.
-- Trigger-only functions: revoke from all roles (triggers bypass EXECUTE checks).
REVOKE ALL ON FUNCTION public._actor_email() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._notify_users(uuid[], text, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_accred_app_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_accred_app_notify() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_accred_doc_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_accred_inspection_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_accred_remediation_notify() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_accred_score_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_allocation_notify() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_application_notify() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_application_status_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_application_status_audit_ins() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_application_status_audit_upd() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_application_status_audit_upd_after() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_attach_scorecard_before_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_log_role_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_maintenance_notify() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_prevent_double_booking() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_recompute_score() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_seed_scores_after_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_verification_item_to_maintenance() FROM PUBLIC, anon, authenticated;

-- Admin-only RPCs: revoke public, grant to authenticated (function performs work; UI already gates by role).
REVOKE ALL ON FUNCTION public.compute_accreditation_score(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.open_remediation_plan(uuid, date, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_reinspection(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.expire_lapsed_allocations() FROM PUBLIC, anon, authenticated;

-- RLS helper functions: needed by policies for authenticated users.
-- (has_role, is_student_owner, current_student_id are already usable; leave EXECUTE for authenticated,
--  but remove anon since no anon-visible policy references them.)
REVOKE ALL ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
REVOKE ALL ON FUNCTION public.is_student_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_student_owner(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.current_student_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_student_id() TO authenticated;

-- Provider token functions: intentionally callable by anon (token acts as credential).
-- Leave default EXECUTE grants in place (public can call with a valid token).
