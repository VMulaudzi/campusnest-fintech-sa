CREATE OR REPLACE FUNCTION public.guard_gap_funding_student_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_portfolio_admin() OR public.has_role(auth.uid(), 'finance_officer') OR public.has_role(auth.uid(), 'funder') THEN
    RETURN NEW;
  END IF;

  IF OLD.status NOT IN ('draft','submitted') THEN
    RAISE EXCEPTION 'This request is already under review and can no longer be edited.';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status NOT IN ('draft','submitted') THEN
    RAISE EXCEPTION 'Only reviewers can change the status of a funding request.';
  END IF;

  NEW.reviewed_by := OLD.reviewed_by;
  NEW.reviewed_at := OLD.reviewed_at;
  NEW.reviewer_notes := OLD.reviewer_notes;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tg_gap_funding_student_guard ON public.gap_funding_requests;
CREATE TRIGGER tg_gap_funding_student_guard
BEFORE UPDATE ON public.gap_funding_requests
FOR EACH ROW EXECUTE FUNCTION public.guard_gap_funding_student_update();