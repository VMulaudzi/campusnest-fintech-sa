CREATE OR REPLACE FUNCTION public.guard_pay_authorization_student_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_pay_operator() THEN
    RETURN NEW;
  END IF;

  -- Immutable money / routing / audit fields for the student
  IF NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.wallet_id IS DISTINCT FROM OLD.wallet_id
     OR NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.merchant_id IS DISTINCT FROM OLD.merchant_id
     OR NEW.accommodation_id IS DISTINCT FROM OLD.accommodation_id
     OR NEW.category IS DISTINCT FROM OLD.category
     OR NEW.escrow_condition IS DISTINCT FROM OLD.escrow_condition
     OR NEW.escrow_met_at IS DISTINCT FROM OLD.escrow_met_at
     OR NEW.released_at IS DISTINCT FROM OLD.released_at
     OR NEW.released_by IS DISTINCT FROM OLD.released_by
     OR NEW.release_reference IS DISTINCT FROM OLD.release_reference
     OR NEW.otp_expires_at IS DISTINCT FROM OLD.otp_expires_at
  THEN
    RAISE EXCEPTION 'Not allowed to change these payment fields.';
  END IF;

  -- The one-time code may only be cleared, never set or altered
  IF NEW.otp_code IS DISTINCT FROM OLD.otp_code AND NEW.otp_code IS NOT NULL THEN
    RAISE EXCEPTION 'Not allowed to change the one-time code.';
  END IF;

  -- Allowed status transitions for the student
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'awaiting_student' AND NEW.status IN ('authorized', 'held_in_escrow', 'cancelled'))
      OR (OLD.status IN ('authorized', 'held_in_escrow') AND NEW.status = 'cancelled')
    ) THEN
      RAISE EXCEPTION 'Not allowed to change this payment to that status.';
    END IF;
  END IF;

  -- authorized_at may only be stamped on the authorizing transition
  IF NEW.authorized_at IS DISTINCT FROM OLD.authorized_at
     AND NOT (OLD.authorized_at IS NULL AND NEW.status IN ('authorized', 'held_in_escrow'))
  THEN
    RAISE EXCEPTION 'Not allowed to change the authorization time.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_pay_authorization_student_update ON public.pay_authorizations;
CREATE TRIGGER guard_pay_authorization_student_update
BEFORE UPDATE ON public.pay_authorizations
FOR EACH ROW EXECUTE FUNCTION public.guard_pay_authorization_student_update();