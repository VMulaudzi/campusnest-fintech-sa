
-- Grow-Link Pay: student-controlled bursary payment authorization layer

CREATE TABLE public.pay_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL UNIQUE REFERENCES public.students(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','frozen','closed')),
  pin_hash text,
  pin_salt text,
  monthly_limit numeric(12,2) NOT NULL DEFAULT 20000,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.pay_wallets TO authenticated;
GRANT ALL ON public.pay_wallets TO service_role;
ALTER TABLE public.pay_wallets ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.pay_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES public.pay_wallets(id) ON DELETE CASCADE,
  bursary_id uuid REFERENCES public.bursaries(id) ON DELETE SET NULL,
  category text NOT NULL DEFAULT 'accommodation'
    CHECK (category IN ('accommodation','meals','transport','books','data','stipend','emergency')),
  period_month date NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available','exhausted','expired','reversed')),
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_pay_allocations_wallet ON public.pay_allocations(wallet_id, period_month DESC);
GRANT SELECT, INSERT, UPDATE ON public.pay_allocations TO authenticated;
GRANT ALL ON public.pay_allocations TO service_role;
ALTER TABLE public.pay_allocations ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.pay_authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid NOT NULL REFERENCES public.pay_wallets(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  category text NOT NULL DEFAULT 'accommodation'
    CHECK (category IN ('accommodation','meals','transport','books','data','stipend','emergency')),
  period_month date,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'awaiting_student'
    CHECK (status IN ('awaiting_student','authorized','held_in_escrow','released','rejected','cancelled','failed')),
  reference text NOT NULL DEFAULT ('GLP-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
  otp_code text,
  otp_expires_at timestamptz,
  escrow_condition text,
  escrow_met_at timestamptz,
  authorized_at timestamptz,
  released_at timestamptz,
  released_by uuid,
  release_reference text,
  rejected_reason text,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_pay_auth_reference ON public.pay_authorizations(reference);
CREATE INDEX idx_pay_auth_student ON public.pay_authorizations(student_id, created_at DESC);
CREATE INDEX idx_pay_auth_accommodation ON public.pay_authorizations(accommodation_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE ON public.pay_authorizations TO authenticated;
GRANT ALL ON public.pay_authorizations TO service_role;
ALTER TABLE public.pay_authorizations ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.pay_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  authorization_id uuid REFERENCES public.pay_authorizations(id) ON DELETE CASCADE,
  wallet_id uuid REFERENCES public.pay_wallets(id) ON DELETE CASCADE,
  actor_id uuid,
  actor_role text,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_pay_events_auth ON public.pay_events(authorization_id, created_at DESC);
GRANT SELECT, INSERT ON public.pay_events TO authenticated;
GRANT ALL ON public.pay_events TO service_role;
ALTER TABLE public.pay_events ENABLE ROW LEVEL SECURITY;

-- helper: is the caller a Grow-Link Pay operator (university finance / admin)
CREATE OR REPLACE FUNCTION public.is_pay_operator()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(),'super_admin')
      OR public.has_role(auth.uid(),'finance_officer')
      OR public.has_role(auth.uid(),'campus_admin')
      OR public.has_role(auth.uid(),'manager');
$$;
REVOKE EXECUTE ON FUNCTION public.is_pay_operator() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_pay_operator() TO authenticated, service_role;

-- helper: wallet belongs to the signed-in student
CREATE OR REPLACE FUNCTION public.owns_pay_wallet(_wallet_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.pay_wallets w
    JOIN public.students s ON s.id = w.student_id
    WHERE w.id = _wallet_id AND s.user_id = auth.uid()
  );
$$;
REVOKE EXECUTE ON FUNCTION public.owns_pay_wallet(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_pay_wallet(uuid) TO authenticated, service_role;

-- Wallets
CREATE POLICY "Students read own wallet" ON public.pay_wallets FOR SELECT TO authenticated
  USING (student_id = public.current_student_id() OR public.is_pay_operator() OR public.funds_student(student_id));
CREATE POLICY "Students update own wallet" ON public.pay_wallets FOR UPDATE TO authenticated
  USING (student_id = public.current_student_id() OR public.is_pay_operator())
  WITH CHECK (student_id = public.current_student_id() OR public.is_pay_operator());
CREATE POLICY "Students create own wallet" ON public.pay_wallets FOR INSERT TO authenticated
  WITH CHECK (student_id = public.current_student_id() OR public.is_pay_operator());

-- Allocations
CREATE POLICY "Wallet parties read allocations" ON public.pay_allocations FOR SELECT TO authenticated
  USING (public.owns_pay_wallet(wallet_id) OR public.is_pay_operator()
         OR (bursary_id IS NOT NULL AND public.funds_bursary(bursary_id)));
CREATE POLICY "Operators load allocations" ON public.pay_allocations FOR INSERT TO authenticated
  WITH CHECK (public.is_pay_operator());
CREATE POLICY "Operators update allocations" ON public.pay_allocations FOR UPDATE TO authenticated
  USING (public.is_pay_operator()) WITH CHECK (public.is_pay_operator());

-- Authorizations
CREATE POLICY "Parties read authorizations" ON public.pay_authorizations FOR SELECT TO authenticated
  USING (
    student_id = public.current_student_id()
    OR public.is_pay_operator()
    OR (accommodation_id IS NOT NULL AND public.owns_accommodation(accommodation_id))
  );
CREATE POLICY "Students create authorizations" ON public.pay_authorizations FOR INSERT TO authenticated
  WITH CHECK (student_id = public.current_student_id() OR public.is_pay_operator());
CREATE POLICY "Parties update authorizations" ON public.pay_authorizations FOR UPDATE TO authenticated
  USING (student_id = public.current_student_id() OR public.is_pay_operator())
  WITH CHECK (student_id = public.current_student_id() OR public.is_pay_operator());

-- Events
CREATE POLICY "Parties read pay events" ON public.pay_events FOR SELECT TO authenticated
  USING (
    public.is_pay_operator()
    OR (wallet_id IS NOT NULL AND public.owns_pay_wallet(wallet_id))
  );
CREATE POLICY "Parties write pay events" ON public.pay_events FOR INSERT TO authenticated
  WITH CHECK (
    public.is_pay_operator()
    OR (wallet_id IS NOT NULL AND public.owns_pay_wallet(wallet_id))
  );

CREATE TRIGGER pay_wallets_updated BEFORE UPDATE ON public.pay_wallets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER pay_allocations_updated BEFORE UPDATE ON public.pay_allocations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER pay_authorizations_updated BEFORE UPDATE ON public.pay_authorizations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Available balance per wallet/category
CREATE OR REPLACE FUNCTION public.pay_wallet_balance(_wallet_id uuid, _category text DEFAULT 'accommodation')
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT sum(amount) FROM public.pay_allocations
    WHERE wallet_id = _wallet_id AND category = _category AND status = 'available'
  ),0)
  - COALESCE((
    SELECT sum(amount) FROM public.pay_authorizations
    WHERE wallet_id = _wallet_id AND category = _category
      AND status IN ('authorized','held_in_escrow','released')
  ),0);
$$;
REVOKE EXECUTE ON FUNCTION public.pay_wallet_balance(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_wallet_balance(uuid, text) TO authenticated, service_role;
