DROP POLICY IF EXISTS "Super admins and owning students can view app events" ON public.application_events;

CREATE POLICY "Staff and owning students can view app events"
ON public.application_events
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'manager')
  OR public.has_role(auth.uid(), 'campus_admin')
  OR public.has_role(auth.uid(), 'university_staff')
  OR EXISTS (
    SELECT 1 FROM public.applications a
    WHERE a.id = application_events.application_id
      AND public.is_student_owner(a.student_id)
  )
);