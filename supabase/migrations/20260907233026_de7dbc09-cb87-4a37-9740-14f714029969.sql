ALTER TABLE public.pay_escrow_accounts DROP CONSTRAINT IF EXISTS pay_escrow_accounts_status_check;
ALTER TABLE public.pay_escrow_accounts ADD CONSTRAINT pay_escrow_accounts_status_check
  CHECK (status = ANY (ARRAY['draft','pending_approval','approved','rejected','suspended','under_review','closed']));