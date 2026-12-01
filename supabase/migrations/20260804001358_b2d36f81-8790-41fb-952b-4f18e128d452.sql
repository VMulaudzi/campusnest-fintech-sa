CREATE TABLE public.pay_escrow_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  purpose text,
  funder_id uuid REFERENCES public.funders(id) ON DELETE SET NULL,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  bank_name text,
  account_holder text,
  account_number_last4 text,
  branch_code text,
  currency text NOT NULL DEFAULT 'ZAR',
  opening_balance numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_approval','approved','rejected','suspended')),
  agent_user_id uuid,
  agent_assigned_at timestamptz,
  agent_assigned_by uuid,
  submitted_at timestamptz,
  submitted_by uuid,
  approved_at timestamptz,
  approved_by uuid,
  decision_notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_escrow_accounts TO authenticated;
GRANT ALL ON public.pay_escrow_accounts TO service_role;

ALTER TABLE public.pay_escrow_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Pay operators manage escrow accounts"
ON public.pay_escrow_accounts FOR ALL TO authenticated
USING (public.is_pay_operator())
WITH CHECK (public.is_pay_operator());

CREATE POLICY "Assigned agent or creator reads escrow account"
ON public.pay_escrow_accounts FOR SELECT TO authenticated
USING (agent_user_id = auth.uid() OR created_by = auth.uid());

CREATE TRIGGER set_pay_escrow_accounts_updated_at
BEFORE UPDATE ON public.pay_escrow_accounts
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.pay_escrow_account_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.pay_escrow_accounts(id) ON DELETE CASCADE,
  actor_id uuid,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.pay_escrow_account_events TO authenticated;
GRANT ALL ON public.pay_escrow_account_events TO service_role;

ALTER TABLE public.pay_escrow_account_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Read escrow history for visible accounts"
ON public.pay_escrow_account_events FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.pay_escrow_accounts a
  WHERE a.id = account_id
    AND (public.is_pay_operator() OR a.agent_user_id = auth.uid() OR a.created_by = auth.uid())
));

CREATE POLICY "Pay operators write escrow history"
ON public.pay_escrow_account_events FOR INSERT TO authenticated
WITH CHECK (public.is_pay_operator());

CREATE INDEX idx_pay_escrow_accounts_status ON public.pay_escrow_accounts(status);
CREATE INDEX idx_pay_escrow_account_events_account ON public.pay_escrow_account_events(account_id, created_at DESC);