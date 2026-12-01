CREATE POLICY "student reps view own reports" ON public.maintenance_requests FOR SELECT TO authenticated
USING (reporter_contact IS NOT NULL AND lower(reporter_contact) = lower(public._actor_email()) AND public.is_residence_rep(accommodation_id));

CREATE OR REPLACE FUNCTION public.funder_sees_accommodation(_accommodation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'funder') AND EXISTS (
    SELECT 1 FROM public.allocations al JOIN public.rooms r ON r.id = al.room_id
    WHERE r.accommodation_id = _accommodation_id AND al.status = 'active'
      AND public.funds_student(al.student_id))
$$;
REVOKE EXECUTE ON FUNCTION public.funder_sees_accommodation(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.funder_sees_accommodation(uuid) TO authenticated;

CREATE POLICY "funders view maintenance where funded students live" ON public.maintenance_requests FOR SELECT TO authenticated
USING (public.funder_sees_accommodation(accommodation_id));