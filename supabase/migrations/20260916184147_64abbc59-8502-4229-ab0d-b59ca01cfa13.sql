CREATE OR REPLACE FUNCTION public.guard_pay_wallet_student_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_pay_operator() THEN
    RETURN NEW;
  END IF;

  IF NEW.monthly_limit IS DISTINCT FROM OLD.monthly_limit
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.pin_hash IS DISTINCT FROM OLD.pin_hash
     OR NEW.pin_salt IS DISTINCT FROM OLD.pin_salt THEN
    RAISE EXCEPTION 'Only Grow-Link Pay staff can change the wallet spending limit, status or PIN.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_pay_wallet_student_update ON public.pay_wallets;
CREATE TRIGGER guard_pay_wallet_student_update
BEFORE UPDATE ON public.pay_wallets
FOR EACH ROW EXECUTE FUNCTION public.guard_pay_wallet_student_update();