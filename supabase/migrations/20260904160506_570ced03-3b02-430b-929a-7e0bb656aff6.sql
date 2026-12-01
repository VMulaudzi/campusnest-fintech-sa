
ALTER TABLE public.universities
  ADD COLUMN IF NOT EXISTS credit_share_percent numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS credit_share_notes text;

ALTER TABLE public.universities
  DROP CONSTRAINT IF EXISTS universities_credit_share_range;
ALTER TABLE public.universities
  ADD CONSTRAINT universities_credit_share_range
  CHECK (credit_share_percent >= 0 AND credit_share_percent <= 100);

DROP POLICY IF EXISTS "university staff update own institution" ON public.universities;
CREATE POLICY "university staff update own institution"
ON public.universities FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'university_staff') AND id = public.staff_university_id())
WITH CHECK (public.has_role(auth.uid(), 'university_staff') AND id = public.staff_university_id());

DROP POLICY IF EXISTS "university staff create campus accommodations" ON public.accommodations;
CREATE POLICY "university staff create campus accommodations"
ON public.accommodations FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'university_staff')
  AND campus_id IN (SELECT c.id FROM public.campuses c WHERE c.university_id = public.staff_university_id())
);

DROP POLICY IF EXISTS "university staff update campus accommodations" ON public.accommodations;
CREATE POLICY "university staff update campus accommodations"
ON public.accommodations FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'university_staff') AND public.staff_sees_accommodation(id))
WITH CHECK (public.has_role(auth.uid(), 'university_staff') AND public.staff_sees_accommodation(id));

DROP POLICY IF EXISTS "university staff decide applications" ON public.applications;
CREATE POLICY "university staff decide applications"
ON public.applications FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'university_staff') AND public.staff_sees_student(student_id))
WITH CHECK (public.has_role(auth.uid(), 'university_staff') AND public.staff_sees_student(student_id));

DROP POLICY IF EXISTS "finance reads payment requests" ON public.payment_requests;
CREATE POLICY "finance reads payment requests"
ON public.payment_requests FOR SELECT TO authenticated
USING (
  public.is_portfolio_admin()
  OR public.has_role(auth.uid(), 'finance_officer')
  OR public.has_role(auth.uid(), 'payment_approver')
  OR created_by = auth.uid()
  OR (accommodation_id IS NOT NULL AND public.owns_accommodation(accommodation_id))
);

DROP POLICY IF EXISTS "finance updates payment requests" ON public.payment_requests;
CREATE POLICY "finance updates payment requests"
ON public.payment_requests FOR UPDATE TO authenticated
USING (
  public.is_portfolio_admin()
  OR public.has_role(auth.uid(), 'finance_officer')
  OR public.has_role(auth.uid(), 'payment_approver')
)
WITH CHECK (
  public.is_portfolio_admin()
  OR public.has_role(auth.uid(), 'finance_officer')
  OR public.has_role(auth.uid(), 'payment_approver')
);

CREATE OR REPLACE FUNCTION public.tg_payment_request_approval_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status IN ('approved','rejected','paid') AND (OLD.status IS DISTINCT FROM NEW.status) THEN
    IF NEW.status IN ('approved','rejected') THEN
      IF NOT (public.has_role(auth.uid(),'payment_approver') OR public.has_role(auth.uid(),'super_admin')) THEN
        RAISE EXCEPTION 'Only a designated payment approver can approve or decline payment requests';
      END IF;
      IF NEW.status = 'approved' AND NEW.approver_signature IS NULL THEN
        RAISE EXCEPTION 'An approver signature is required before a payment request is approved';
      END IF;
    ELSIF NOT (public.is_portfolio_admin()
               OR public.has_role(auth.uid(),'finance_officer')
               OR public.has_role(auth.uid(),'payment_approver')) THEN
      RAISE EXCEPTION 'Only finance officers or Grow-Link administrators can mark payment requests as paid';
    END IF;

    IF NEW.status = 'approved' AND NEW.requester_user_id IS NOT NULL AND NEW.requester_user_id = auth.uid() THEN
      RAISE EXCEPTION 'A payment request cannot be approved by its requester';
    END IF;

    IF NEW.status IN ('approved','rejected') THEN
      NEW.approver_user_id := COALESCE(NEW.approver_user_id, auth.uid());
      NEW.approved_at := COALESCE(NEW.approved_at, now());
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
