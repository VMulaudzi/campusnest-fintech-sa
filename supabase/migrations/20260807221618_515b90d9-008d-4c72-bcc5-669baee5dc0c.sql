CREATE OR REPLACE FUNCTION public.application_transition_allowed(_from public.application_status, _to public.application_status)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE _from
    WHEN 'submitted'      THEN _to IN ('under_review','approved','rejected','waitlisted','withdrawn')
    WHEN 'under_review'   THEN _to IN ('approved','rejected','waitlisted','withdrawn')
    WHEN 'waitlisted'     THEN _to IN ('under_review','approved','rejected','withdrawn')
    WHEN 'approved'       THEN _to IN ('room_allocated','under_review','rejected','withdrawn')
    WHEN 'room_allocated' THEN _to IN ('approved','withdrawn')
    WHEN 'rejected'       THEN _to IN ('under_review')
    WHEN 'withdrawn'      THEN _to IN ('under_review')
    ELSE false
  END
$$;

CREATE OR REPLACE FUNCTION public.can_transition_application(_user_id uuid, _application_id uuid, _to public.application_status)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _is_owner boolean;
BEGIN
  IF _user_id IS NULL THEN
    RETURN true;
  END IF;
  IF public.has_role(_user_id, 'super_admin') THEN
    RETURN true;
  END IF;

  IF public.has_role(_user_id, 'accommodation_provider')
     AND _to IN ('under_review','approved','rejected','waitlisted')
     AND public.provider_owns_application(_application_id) THEN
    RETURN true;
  END IF;

  IF _to IN ('approved','rejected','room_allocated')
     AND (public.has_role(_user_id, 'manager') OR public.has_role(_user_id, 'campus_admin')) THEN
    RETURN true;
  END IF;

  IF _to IN ('under_review','waitlisted')
     AND (public.has_role(_user_id, 'manager') OR public.has_role(_user_id, 'campus_admin')
          OR public.has_role(_user_id, 'university_staff')) THEN
    RETURN true;
  END IF;

  IF _to = 'withdrawn' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.applications a
      WHERE a.id = _application_id AND public.is_student_owner(a.student_id)
    ) INTO _is_owner;
    IF _is_owner THEN RETURN true; END IF;
    IF public.has_role(_user_id, 'manager') OR public.has_role(_user_id, 'campus_admin') THEN
      RETURN true;
    END IF;
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.can_transition_application(uuid, uuid, public.application_status) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_transition_application(uuid, uuid, public.application_status) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.application_transition_allowed(public.application_status, public.application_status) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.application_transition_allowed(public.application_status, public.application_status) TO authenticated, service_role;