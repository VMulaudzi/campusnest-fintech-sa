CREATE OR REPLACE FUNCTION public.guard_gap_funding_student_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _is_reviewer boolean;
BEGIN
  _is_reviewer := public.is_portfolio_admin()
    OR public.has_role(auth.uid(), 'university_staff')
    OR public.has_role(auth.uid(), 'university_approver');

  IF NOT _is_reviewer THEN
    IF OLD.status NOT IN ('draft','submitted') THEN
      RAISE EXCEPTION 'This request is already under review and can no longer be edited.';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status NOT IN ('draft','submitted') THEN
      RAISE EXCEPTION 'Only reviewers can change the status of a funding request.';
    END IF;
    NEW.reviewed_by := OLD.reviewed_by;
    NEW.reviewed_at := OLD.reviewed_at;
    NEW.reviewer_notes := OLD.reviewer_notes;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.guard_gap_funding_student_update() FROM public, anon, authenticated;