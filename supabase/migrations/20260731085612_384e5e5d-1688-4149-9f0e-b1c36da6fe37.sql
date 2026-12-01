
-- Helper checks (SECURITY DEFINER breaks the policy recursion cycle)
CREATE OR REPLACE FUNCTION public.student_allocated_to_room(_room_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.allocations a
    WHERE a.room_id = _room_id AND public.is_student_owner(a.student_id)
  )
$$;

CREATE OR REPLACE FUNCTION public.owns_room(_room_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rooms r
    JOIN public.accommodations a ON a.id = r.accommodation_id
    WHERE r.id = _room_id AND a.owner_user_id = auth.uid()
  )
$$;

CREATE OR REPLACE FUNCTION public.student_in_accommodation(_accommodation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rooms r
    JOIN public.allocations a ON a.room_id = r.id
    WHERE r.accommodation_id = _accommodation_id AND public.is_student_owner(a.student_id)
  )
$$;

REVOKE ALL ON FUNCTION public.student_allocated_to_room(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.owns_room(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.student_in_accommodation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_allocated_to_room(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owns_room(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.student_in_accommodation(uuid) TO authenticated;

DROP POLICY IF EXISTS "student reads own rooms" ON public.rooms;
CREATE POLICY "student reads own rooms" ON public.rooms FOR SELECT TO authenticated
  USING (public.student_allocated_to_room(id));

DROP POLICY IF EXISTS "owner reads own allocations" ON public.allocations;
CREATE POLICY "owner reads own allocations" ON public.allocations FOR SELECT TO authenticated
  USING (public.owns_room(room_id));

DROP POLICY IF EXISTS "student reads own accommodations" ON public.accommodations;
CREATE POLICY "student reads own accommodations" ON public.accommodations FOR SELECT TO authenticated
  USING (public.student_in_accommodation(id));
