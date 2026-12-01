ALTER TABLE public.pay_payout_approvals
  ADD COLUMN IF NOT EXISTS payout_id uuid REFERENCES public.pay_student_payouts(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS pay_payout_approvals_payout_idx
  ON public.pay_payout_approvals(payout_id) WHERE payout_id IS NOT NULL;