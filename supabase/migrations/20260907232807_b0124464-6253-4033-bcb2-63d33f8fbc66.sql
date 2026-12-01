-- 1. Escrow scope columns
ALTER TABLE public.pay_escrow_accounts
  ADD COLUMN IF NOT EXISTS university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS programme_code text,
  ADD COLUMN IF NOT EXISTS academic_year text,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS closed_by uuid,
  ADD COLUMN IF NOT EXISTS close_reason text;

CREATE INDEX IF NOT EXISTS pay_escrow_accounts_university_idx ON public.pay_escrow_accounts(university_id);
CREATE INDEX IF NOT EXISTS pay_escrow_accounts_funder_idx ON public.pay_escrow_accounts(funder_id);

DROP POLICY IF EXISTS "funders read own escrow accounts" ON public.pay_escrow_accounts;
CREATE POLICY "funders read own escrow accounts" ON public.pay_escrow_accounts
  FOR SELECT TO authenticated
  USING (funder_id IS NOT NULL AND public.owns_funder(funder_id));

DROP POLICY IF EXISTS "university team reads own escrow accounts" ON public.pay_escrow_accounts;
CREATE POLICY "university team reads own escrow accounts" ON public.pay_escrow_accounts
  FOR SELECT TO authenticated
  USING (university_id IS NOT NULL AND public.can_manage_university(university_id));

-- 2. Escrow money log
CREATE TABLE IF NOT EXISTS public.pay_escrow_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.pay_escrow_accounts(id) ON DELETE CASCADE,
  entry_type text NOT NULL CHECK (entry_type IN ('deposit','reservation','reservation_release','settlement','fee','reversal','adjustment')),
  amount numeric NOT NULL CHECK (amount >= 0),
  reference text,
  description text,
  disbursement_id uuid,
  batch_item_id uuid REFERENCES public.pay_batch_items(id) ON DELETE SET NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.pay_escrow_ledger TO authenticated;
GRANT ALL ON public.pay_escrow_ledger TO service_role;
ALTER TABLE public.pay_escrow_ledger ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS pay_escrow_ledger_account_idx ON public.pay_escrow_ledger(account_id);

CREATE POLICY "escrow ledger admins manage" ON public.pay_escrow_ledger
  FOR ALL TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin') OR public.has_role(auth.uid(),'finance_officer'))
  WITH CHECK (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin') OR public.has_role(auth.uid(),'finance_officer'));

CREATE POLICY "escrow ledger owners read" ON public.pay_escrow_ledger
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.pay_escrow_accounts a
    WHERE a.id = pay_escrow_ledger.account_id
      AND ((a.funder_id IS NOT NULL AND public.owns_funder(a.funder_id))
        OR (a.university_id IS NOT NULL AND public.can_manage_university(a.university_id)))
  ));

CREATE OR REPLACE FUNCTION public.pay_escrow_balances(_account_id uuid)
RETURNS TABLE (opening numeric, deposits numeric, reserved numeric, settled numeric, fees numeric, reversals numeric, available numeric)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH a AS (SELECT coalesce(opening_balance,0) AS opening FROM public.pay_escrow_accounts WHERE id = _account_id),
  l AS (
    SELECT
      coalesce(sum(amount) FILTER (WHERE entry_type='deposit'),0) AS dep,
      coalesce(sum(amount) FILTER (WHERE entry_type='reservation'),0) AS res,
      coalesce(sum(amount) FILTER (WHERE entry_type='reservation_release'),0) AS rel,
      coalesce(sum(amount) FILTER (WHERE entry_type='settlement'),0) AS set_,
      coalesce(sum(amount) FILTER (WHERE entry_type='fee'),0) AS fee,
      coalesce(sum(amount) FILTER (WHERE entry_type='reversal'),0) AS rev,
      coalesce(sum(amount) FILTER (WHERE entry_type='adjustment'),0) AS adj
    FROM public.pay_escrow_ledger WHERE account_id = _account_id
  )
  SELECT a.opening,
         l.dep,
         greatest(l.res - l.rel - l.set_, 0),
         l.set_ - l.rev,
         l.fee,
         l.rev,
         a.opening + l.dep + l.adj + l.rev - greatest(l.res - l.rel - l.set_,0) - l.set_ - l.fee
  FROM a, l;
$$;

REVOKE EXECUTE ON FUNCTION public.pay_escrow_balances(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pay_escrow_balances(uuid) TO authenticated, service_role;

-- 3. Student bank accounts
CREATE TABLE IF NOT EXISTS public.pay_student_bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  bank_name text NOT NULL,
  account_holder text NOT NULL,
  account_number_last4 text NOT NULL,
  branch_code text,
  account_type text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','failed','on_hold')),
  hold_reason text,
  verified_at timestamptz,
  verified_by uuid,
  failure_reason text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id)
);

GRANT SELECT, INSERT, UPDATE ON public.pay_student_bank_accounts TO authenticated;
GRANT ALL ON public.pay_student_bank_accounts TO service_role;
ALTER TABLE public.pay_student_bank_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bank accounts admins manage" ON public.pay_student_bank_accounts
  FOR ALL TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin') OR public.has_role(auth.uid(),'finance_officer'))
  WITH CHECK (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin') OR public.has_role(auth.uid(),'finance_officer'));

CREATE POLICY "students read own bank account" ON public.pay_student_bank_accounts
  FOR SELECT TO authenticated
  USING (public.is_student_owner(student_id));

CREATE TRIGGER pay_student_bank_accounts_updated_at
  BEFORE UPDATE ON public.pay_student_bank_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.tg_pay_bank_reverify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
      NEW.bank_name IS DISTINCT FROM OLD.bank_name
      OR NEW.account_holder IS DISTINCT FROM OLD.account_holder
      OR NEW.account_number_last4 IS DISTINCT FROM OLD.account_number_last4
      OR NEW.branch_code IS DISTINCT FROM OLD.branch_code
    ) AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    NEW.status := 'on_hold';
    NEW.hold_reason := 'Bank details changed — reverification required before any payout.';
    NEW.verified_at := NULL;
    NEW.verified_by := NULL;
  END IF;
  IF NEW.status = 'verified' AND (OLD IS NULL OR OLD.status IS DISTINCT FROM 'verified') THEN
    NEW.verified_at := now();
    NEW.hold_reason := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_pay_bank_reverify() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER pay_student_bank_reverify
  BEFORE INSERT OR UPDATE ON public.pay_student_bank_accounts
  FOR EACH ROW EXECUTE FUNCTION public.tg_pay_bank_reverify();

-- 4. Student payouts (disbursements) from escrow
CREATE TABLE IF NOT EXISTS public.pay_student_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid REFERENCES public.pay_batches(id) ON DELETE SET NULL,
  batch_item_id uuid REFERENCES public.pay_batch_items(id) ON DELETE SET NULL,
  escrow_account_id uuid REFERENCES public.pay_escrow_accounts(id) ON DELETE SET NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  funder_id uuid REFERENCES public.funders(id) ON DELETE SET NULL,
  university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL,
  category text NOT NULL,
  period_month date NOT NULL,
  gross_amount numeric NOT NULL DEFAULT 0,
  fee_rate numeric NOT NULL DEFAULT 0,
  fee_amount numeric NOT NULL DEFAULT 0,
  fee_payer text NOT NULL DEFAULT 'funder' CHECK (fee_payer IN ('funder','recipient','shared','waived')),
  net_amount numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'awaiting_verification' CHECK (status IN ('awaiting_verification','ready','reserved','processing','paid','failed','rejected','reversed','on_hold')),
  settlement_status text NOT NULL DEFAULT 'unsettled' CHECK (settlement_status IN ('unsettled','sent_to_bank','settled','returned','reversed')),
  bank_status text NOT NULL DEFAULT 'pending',
  reference text,
  exception_reason text,
  reserved_at timestamptz,
  released_at timestamptz,
  released_by uuid,
  settled_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.pay_student_payouts TO authenticated;
GRANT ALL ON public.pay_student_payouts TO service_role;
ALTER TABLE public.pay_student_payouts ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS pay_student_payouts_batch_idx ON public.pay_student_payouts(batch_id);
CREATE INDEX IF NOT EXISTS pay_student_payouts_student_idx ON public.pay_student_payouts(student_id);
CREATE UNIQUE INDEX IF NOT EXISTS pay_student_payouts_item_uniq ON public.pay_student_payouts(batch_item_id) WHERE batch_item_id IS NOT NULL;

CREATE POLICY "payouts admins manage" ON public.pay_student_payouts
  FOR ALL TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin') OR public.has_role(auth.uid(),'finance_officer'))
  WITH CHECK (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin') OR public.has_role(auth.uid(),'finance_officer'));

CREATE POLICY "payouts funder reads own" ON public.pay_student_payouts
  FOR SELECT TO authenticated
  USING (funder_id IS NOT NULL AND public.owns_funder(funder_id));

CREATE POLICY "payouts university reads own" ON public.pay_student_payouts
  FOR SELECT TO authenticated
  USING (university_id IS NOT NULL AND public.can_manage_university(university_id));

CREATE POLICY "payouts student reads own" ON public.pay_student_payouts
  FOR SELECT TO authenticated
  USING (student_id IS NOT NULL AND public.is_student_owner(student_id));

CREATE TRIGGER pay_student_payouts_updated_at
  BEFORE UPDATE ON public.pay_student_payouts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Exceptions register
CREATE TABLE IF NOT EXISTS public.pay_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('batch','payout','escrow','bank')),
  batch_id uuid REFERENCES public.pay_batches(id) ON DELETE CASCADE,
  payout_id uuid REFERENCES public.pay_student_payouts(id) ON DELETE CASCADE,
  escrow_account_id uuid REFERENCES public.pay_escrow_accounts(id) ON DELETE CASCADE,
  code text NOT NULL,
  reason text NOT NULL,
  actor_id uuid,
  resolved_at timestamptz,
  resolved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.pay_exceptions TO authenticated;
GRANT ALL ON public.pay_exceptions TO service_role;
ALTER TABLE public.pay_exceptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "exceptions admins manage" ON public.pay_exceptions
  FOR ALL TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin') OR public.has_role(auth.uid(),'finance_officer'))
  WITH CHECK (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin') OR public.has_role(auth.uid(),'finance_officer'));

CREATE POLICY "exceptions university reads own" ON public.pay_exceptions
  FOR SELECT TO authenticated
  USING (batch_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.pay_batches b WHERE b.id = pay_exceptions.batch_id AND public.can_manage_university(b.university_id)
  ));

-- 6. Maker-checker: record the exception when someone tries to approve their own batch
CREATE OR REPLACE FUNCTION public.tg_pay_batch_maker_checker()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'university_approved' THEN
    IF OLD.status <> 'awaiting_university_approval' THEN
      RAISE EXCEPTION 'A batch can only be approved once it has been submitted for approval.';
    END IF;
    IF _uid IS NOT NULL AND (_uid = OLD.prepared_by OR _uid = OLD.submitted_by) AND NOT public.is_portfolio_admin() THEN
      INSERT INTO public.pay_exceptions (scope, batch_id, code, reason, actor_id)
      VALUES ('batch', NEW.id, 'self_approval_blocked',
              'Approval blocked: the same person prepared or submitted this batch. A second approver must review it.', _uid);
      RAISE EXCEPTION 'You cannot approve a batch you prepared or submitted. A different approver must review it.';
    END IF;
    IF _uid IS NOT NULL
       AND NOT public.is_portfolio_admin()
       AND NOT public.has_role(_uid,'university_approver')
       AND NOT public.has_role(_uid,'campus_admin') THEN
      INSERT INTO public.pay_exceptions (scope, batch_id, code, reason, actor_id)
      VALUES ('batch', NEW.id, 'approver_not_authorised',
              'Approval blocked: this user does not hold the university approver role.', _uid);
      RAISE EXCEPTION 'Only a university approver may approve a funding batch.';
    END IF;
    NEW.approved_by := coalesce(NEW.approved_by, _uid);
    NEW.approved_at := coalesce(NEW.approved_at, now());
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'rejected' THEN
    IF coalesce(btrim(NEW.decision_reason), '') = '' THEN
      RAISE EXCEPTION 'A rejection needs a written reason.';
    END IF;
    NEW.rejected_by := coalesce(NEW.rejected_by, _uid);
    NEW.rejected_at := coalesce(NEW.rejected_at, now());
    INSERT INTO public.pay_exceptions (scope, batch_id, code, reason, actor_id)
    VALUES ('batch', NEW.id, 'batch_rejected', NEW.decision_reason, _uid);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_pay_batch_maker_checker() FROM PUBLIC, anon, authenticated;