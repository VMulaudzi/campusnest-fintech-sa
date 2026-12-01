
CREATE OR REPLACE FUNCTION public.provider_owns_application(_application_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.applications a
    WHERE a.id = _application_id
      AND public.owns_accommodation(COALESCE(a.accommodation_id, a.preferred_accommodation_id))
  )
$$;

CREATE OR REPLACE FUNCTION public.provider_sees_student(_student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.allocations al
    JOIN public.rooms r ON r.id = al.room_id
    WHERE al.student_id = _student_id AND public.owns_accommodation(r.accommodation_id)
  ) OR EXISTS (
    SELECT 1 FROM public.applications a
    WHERE a.student_id = _student_id
      AND public.owns_accommodation(COALESCE(a.accommodation_id, a.preferred_accommodation_id))
  )
$$;

REVOKE ALL ON FUNCTION public.provider_owns_application(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.provider_sees_student(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.provider_owns_application(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.provider_sees_student(uuid) TO authenticated;

CREATE POLICY "provider reads own residence students" ON public.students
FOR SELECT TO authenticated
USING (has_role(auth.uid(), 'accommodation_provider'::app_role) AND public.provider_sees_student(id));

CREATE POLICY "provider reads own residence applications" ON public.applications
FOR SELECT TO authenticated
USING (has_role(auth.uid(), 'accommodation_provider'::app_role) AND public.owns_accommodation(COALESCE(accommodation_id, preferred_accommodation_id)));

CREATE POLICY "provider updates own residence applications" ON public.applications
FOR UPDATE TO authenticated
USING (has_role(auth.uid(), 'accommodation_provider'::app_role) AND public.provider_owns_application(id))
WITH CHECK (has_role(auth.uid(), 'accommodation_provider'::app_role) AND public.owns_accommodation(COALESCE(accommodation_id, preferred_accommodation_id)));

CREATE POLICY "provider manages own building allocations" ON public.allocations
FOR INSERT TO authenticated
WITH CHECK (has_role(auth.uid(), 'accommodation_provider'::app_role) AND public.owns_room(room_id));

CREATE POLICY "provider updates own building allocations" ON public.allocations
FOR UPDATE TO authenticated
USING (has_role(auth.uid(), 'accommodation_provider'::app_role) AND public.owns_room(room_id))
WITH CHECK (has_role(auth.uid(), 'accommodation_provider'::app_role) AND public.owns_room(room_id));

CREATE POLICY "provider manages own residence invoices" ON public.invoices
FOR INSERT TO authenticated
WITH CHECK (has_role(auth.uid(), 'accommodation_provider'::app_role) AND public.owns_accommodation(accommodation_id));

CREATE POLICY "provider updates own residence invoices" ON public.invoices
FOR UPDATE TO authenticated
USING (has_role(auth.uid(), 'accommodation_provider'::app_role) AND public.owns_accommodation(accommodation_id))
WITH CHECK (has_role(auth.uid(), 'accommodation_provider'::app_role) AND public.owns_accommodation(accommodation_id));
