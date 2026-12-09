-- Students may only cancel their own payments; authorizing happens on the server after the PIN + one-time code check.
CREATE OR REPLACE FUNCTION public.guard_pay_authorization_student_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF public.is_pay_operator() OR coalesce(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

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
     OR NEW.authorized_at IS DISTINCT FROM OLD.authorized_at
     OR NEW.funder_directed IS DISTINCT FROM OLD.funder_directed
  THEN
    RAISE EXCEPTION 'Not allowed to change these payment fields.';
  END IF;

  IF NEW.otp_code IS DISTINCT FROM OLD.otp_code AND NEW.otp_code IS NOT NULL THEN
    RAISE EXCEPTION 'Not allowed to change the one-time code.';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (OLD.status IN ('awaiting_student', 'authorized', 'held_in_escrow') AND NEW.status = 'cancelled') THEN
      RAISE EXCEPTION 'Not allowed to change this payment to that status. Approve payments with your PIN and one-time code in the app.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- Students may only raise a request that still needs their approval.
CREATE OR REPLACE FUNCTION public.tg_pay_authorization_insert_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF public.is_pay_operator() OR coalesce(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM 'awaiting_student'
     OR NEW.authorized_at IS NOT NULL OR NEW.escrow_met_at IS NOT NULL
     OR NEW.released_at IS NOT NULL OR NEW.released_by IS NOT NULL OR NEW.release_reference IS NOT NULL
     OR NEW.otp_code IS NOT NULL OR NEW.otp_expires_at IS NOT NULL
     OR coalesce(NEW.funder_directed, false) THEN
    RAISE EXCEPTION 'A new payment request must wait for your approval with PIN and one-time code.';
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS trg_pay_authorization_insert_guard ON public.pay_authorizations;
CREATE TRIGGER trg_pay_authorization_insert_guard BEFORE INSERT ON public.pay_authorizations
  FOR EACH ROW EXECUTE FUNCTION public.tg_pay_authorization_insert_guard();

-- Release controls: authorized first, escrow condition met, covering escrow account approved,
-- and the account's payout sign-off (agent and/or finance, two different people) approved.
CREATE OR REPLACE FUNCTION public.tg_pay_release_controls()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  _funder uuid;
  _acc record;
  _need_agent boolean;
  _need_finance boolean;
  _ap record;
BEGIN
  IF NEW.status <> 'released' OR (TG_OP = 'UPDATE' AND OLD.status = 'released') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'authorized' THEN
    RAISE EXCEPTION 'Payment held: only an authorized payment can be released.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.escrow_condition IS NOT NULL AND NEW.escrow_met_at IS NULL THEN
    RAISE EXCEPTION 'Payment held: the escrow condition (%) has not been confirmed.', NEW.escrow_condition USING ERRCODE = 'check_violation';
  END IF;

  SELECT b.funder_id INTO _funder FROM public.bursaries b
   WHERE b.student_id = NEW.student_id ORDER BY b.created_at DESC LIMIT 1;

  SELECT e.id, e.name, e.status, e.require_agent_approval, e.require_finance_approval, e.auto_approve_below
    INTO _acc
    FROM public.pay_escrow_accounts e
   WHERE (e.accommodation_id IS NOT NULL AND e.accommodation_id = NEW.accommodation_id)
      OR (e.accommodation_id IS NULL AND e.funder_id IS NOT NULL AND e.funder_id = _funder)
      OR (e.accommodation_id IS NULL AND e.funder_id IS NULL)
   ORDER BY CASE WHEN e.accommodation_id = NEW.accommodation_id THEN 0 WHEN e.funder_id = _funder THEN 1 ELSE 2 END,
            CASE WHEN e.status = 'approved' THEN 0 ELSE 1 END,
            e.created_at DESC
   LIMIT 1;

  IF _acc.id IS NULL THEN
    RAISE EXCEPTION 'Payment held: no escrow account covers this payment.' USING ERRCODE = 'check_violation';
  END IF;
  IF _acc.status <> 'approved' THEN
    RAISE EXCEPTION 'Payment held: the escrow account "%" is not approved (%).', _acc.name, _acc.status USING ERRCODE = 'check_violation';
  END IF;

  _need_agent := _acc.require_agent_approval;
  _need_finance := _acc.require_finance_approval;
  IF coalesce(_acc.auto_approve_below, 0) > 0 AND NEW.amount > 0 AND NEW.amount < _acc.auto_approve_below THEN
    _need_agent := false; _need_finance := false;
  END IF;

  IF _need_agent OR _need_finance THEN
    SELECT * INTO _ap FROM public.pay_payout_approvals p
     WHERE p.authorization_id = NEW.id AND p.escrow_account_id = _acc.id AND p.status = 'approved'
     ORDER BY p.created_at DESC LIMIT 1;
    IF _ap.id IS NULL THEN
      RAISE EXCEPTION 'Payment held: the payout has not been signed off on escrow account "%".', _acc.name USING ERRCODE = 'check_violation';
    END IF;
    IF (_need_agent AND _ap.agent_decision IS DISTINCT FROM 'approved')
       OR (_need_finance AND _ap.finance_decision IS DISTINCT FROM 'approved') THEN
      RAISE EXCEPTION 'Payment held: the payout sign-off on escrow account "%" is incomplete.', _acc.name USING ERRCODE = 'check_violation';
    END IF;
    IF _need_agent AND _need_finance AND _ap.agent_decided_by IS NOT DISTINCT FROM _ap.finance_decided_by THEN
      RAISE EXCEPTION 'Payment held: the escrow agent and the finance office sign-off must come from two different people.' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.tg_pay_release_controls() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_pay_authorization_insert_guard() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_pay_release_controls ON public.pay_authorizations;
CREATE TRIGGER trg_pay_release_controls BEFORE INSERT OR UPDATE OF status ON public.pay_authorizations
  FOR EACH ROW EXECUTE FUNCTION public.tg_pay_release_controls();