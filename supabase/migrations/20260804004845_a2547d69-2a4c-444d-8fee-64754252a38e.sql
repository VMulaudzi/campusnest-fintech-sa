-- 1. Per-escrow approval rules
ALTER TABLE public.pay_escrow_accounts
  ADD COLUMN IF NOT EXISTS require_agent_approval boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS require_finance_approval boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auto_approve_below numeric(12,2) NOT NULL DEFAULT 0;

-- 2. Payout approvals
CREATE TABLE IF NOT EXISTS public.pay_payout_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escrow_account_id uuid NOT NULL REFERENCES public.pay_escrow_accounts(id) ON DELETE CASCADE,
  authorization_id uuid REFERENCES public.pay_authorizations(id) ON DELETE CASCADE,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  purpose text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  require_agent boolean NOT NULL DEFAULT true,
  require_finance boolean NOT NULL DEFAULT false,
  agent_user_id uuid,
  agent_decision text CHECK (agent_decision IN ('approved','rejected')),
  agent_decided_by uuid,
  agent_decided_at timestamptz,
  agent_notes text,
  finance_decision text CHECK (finance_decision IN ('approved','rejected')),
  finance_decided_by uuid,
  finance_decided_at timestamptz,
  finance_notes text,
  requested_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pay_payout_approvals_auth ON public.pay_payout_approvals(authorization_id);
CREATE INDEX IF NOT EXISTS idx_pay_payout_approvals_status ON public.pay_payout_approvals(status);

GRANT SELECT, INSERT, UPDATE ON public.pay_payout_approvals TO authenticated;
GRANT ALL ON public.pay_payout_approvals TO service_role;

ALTER TABLE public.pay_payout_approvals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Pay operators manage payout approvals"
  ON public.pay_payout_approvals FOR ALL TO authenticated
  USING (public.is_pay_operator())
  WITH CHECK (public.is_pay_operator());

CREATE POLICY "Assigned agent reads payout approvals"
  ON public.pay_payout_approvals FOR SELECT TO authenticated
  USING (agent_user_id = auth.uid() OR requested_by = auth.uid());

CREATE POLICY "Assigned agent decides payout approvals"
  ON public.pay_payout_approvals FOR UPDATE TO authenticated
  USING (agent_user_id = auth.uid())
  WITH CHECK (agent_user_id = auth.uid());

CREATE TRIGGER set_pay_payout_approvals_updated_at
  BEFORE UPDATE ON public.pay_payout_approvals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Security fix: pay_schedule_items must not be readable by every signed-in user
DROP POLICY IF EXISTS "Schedule lines follow the schedule" ON public.pay_schedule_items;

CREATE POLICY "Schedule lines follow the schedule"
  ON public.pay_schedule_items FOR SELECT TO authenticated
  USING (
    public.is_pay_operator()
    OR EXISTS (
      SELECT 1 FROM public.pay_schedules s
      WHERE s.id = pay_schedule_items.schedule_id
        AND (
          public.is_student_owner(s.student_id)
          OR (s.merchant_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.pay_merchants m
            WHERE m.id = s.merchant_id AND m.owner_user_id = auth.uid()
          ))
          OR public.can_view_job_message(NULL)
        )
    )
  );