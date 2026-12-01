CREATE OR REPLACE FUNCTION public.student_can_see_maintenance(_room_id uuid, _accommodation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.allocations a
    JOIN public.rooms r ON r.id = a.room_id
    WHERE a.student_id = public.current_student_id()
      AND a.status IN ('pending','active')
      AND (
        (_room_id IS NOT NULL AND a.room_id = _room_id)
        OR (_room_id IS NULL AND _accommodation_id IS NOT NULL AND r.accommodation_id = _accommodation_id)
      )
  )
$$;

REVOKE ALL ON FUNCTION public.student_can_see_maintenance(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.student_can_see_maintenance(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "students view maintenance for their allocated room" ON public.maintenance_requests;
CREATE POLICY "students view maintenance for their allocated room"
ON public.maintenance_requests FOR SELECT TO authenticated
USING (public.student_can_see_maintenance(room_id, accommodation_id));