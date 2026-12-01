CREATE OR REPLACE FUNCTION public.application_transition_allowed(_from application_status, _to application_status)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE _from
    WHEN 'submitted'      THEN _to IN ('under_review','rejected','withdrawn')
    WHEN 'under_review'   THEN _to IN ('approved','rejected','waitlisted','withdrawn')
    WHEN 'waitlisted'     THEN _to IN ('under_review','approved','rejected','withdrawn')
    WHEN 'approved'       THEN _to IN ('room_allocated','under_review','rejected','withdrawn')
    WHEN 'room_allocated' THEN _to IN ('approved','withdrawn')
    WHEN 'rejected'       THEN _to IN ('under_review')
    WHEN 'withdrawn'      THEN _to IN ('under_review')
    ELSE false
  END
$$;