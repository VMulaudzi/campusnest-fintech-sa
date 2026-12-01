CREATE OR REPLACE FUNCTION public.is_maintenance_operator(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(_user_id, 'super_admin')
      OR public.has_role(_user_id, 'campus_admin')
      OR public.has_role(_user_id, 'manager')
      OR public.has_role(_user_id, 'university_staff')
      OR public.has_role(_user_id, 'accommodation_provider')
$$;

REVOKE ALL ON FUNCTION public.is_maintenance_operator(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_maintenance_operator(uuid) TO authenticated, service_role;

-- True when the current user actually resides in the given accommodation/room
CREATE OR REPLACE FUNCTION public.is_resident_of(_accommodation_id uuid, _room_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.allocations a
    JOIN public.rooms r ON r.id = a.room_id
    WHERE a.student_id = public.current_student_id()
      AND a.status IN ('pending','active')
      AND (_room_id IS NULL OR a.room_id = _room_id)
      AND (_accommodation_id IS NULL OR r.accommodation_id = _accommodation_id)
  )
$$;

REVOKE ALL ON FUNCTION public.is_resident_of(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_resident_of(uuid, uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "reps and staff create maintenance" ON public.maintenance_requests;

CREATE POLICY "reps and staff create maintenance"
ON public.maintenance_requests
FOR INSERT
TO authenticated
WITH CHECK (
  status = 'open'::maintenance_status
  AND accommodation_id IS NOT NULL
  AND reporter_name IS NOT NULL
  AND (
    (reporter_role = 'staff'::maintenance_reporter_role
      AND public.is_maintenance_operator(auth.uid()))
    OR
    (reporter_role = 'house_rep'::maintenance_reporter_role
      AND public.is_resident_of(accommodation_id, room_id))
  )
);

DROP POLICY IF EXISTS "students create own maintenance" ON public.maintenance_requests;

CREATE POLICY "students create own maintenance"
ON public.maintenance_requests
FOR INSERT
TO authenticated
WITH CHECK (
  status = 'open'::maintenance_status
  AND student_id IS NOT NULL
  AND public.is_student_owner(student_id)
  AND reporter_role = 'student'::maintenance_reporter_role
  AND public.is_resident_of(accommodation_id, room_id)
);