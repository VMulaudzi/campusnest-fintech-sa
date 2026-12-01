
DROP POLICY IF EXISTS "Authenticated can view accreditation audit log" ON public.accreditation_audit_log;
CREATE POLICY "Super admins can view accreditation audit log"
  ON public.accreditation_audit_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "app events readable by authed" ON public.application_events;
CREATE POLICY "Super admins and owning students can view app events"
  ON public.application_events FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR EXISTS (
      SELECT 1 FROM public.applications a
      WHERE a.id = application_events.application_id
        AND public.is_student_owner(a.student_id)
    )
  );
