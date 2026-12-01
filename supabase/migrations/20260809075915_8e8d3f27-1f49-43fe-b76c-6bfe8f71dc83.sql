ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'reseller';

CREATE TABLE public.resellers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  full_name text NOT NULL,
  email text,
  phone text,
  company text,
  code text UNIQUE,
  commission_rate numeric NOT NULL DEFAULT 0.5 CHECK (commission_rate >= 0 AND commission_rate <= 1),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.reseller_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reseller_id uuid NOT NULL REFERENCES public.resellers(id) ON DELETE CASCADE,
  accommodation_id uuid UNIQUE REFERENCES public.accommodations(id) ON DELETE SET NULL,
  provider_application_id uuid REFERENCES public.provider_applications(id) ON DELETE SET NULL,
  provider_user_id uuid,
  company_name text NOT NULL,
  property_name text,
  contact_person text,
  contact_email text,
  contact_phone text,
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','signed_up','active','rejected')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_reseller_referrals_reseller ON public.reseller_referrals(reseller_id);

CREATE TABLE public.reseller_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reseller_id uuid NOT NULL REFERENCES public.resellers(id) ON DELETE CASCADE,
  referral_id uuid REFERENCES public.reseller_referrals(id) ON DELETE SET NULL,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  placement_charge_id uuid UNIQUE REFERENCES public.placement_charges(id) ON DELETE CASCADE,
  allocation_id uuid REFERENCES public.allocations(id) ON DELETE SET NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  gross_cents integer NOT NULL DEFAULT 20000,
  rate numeric NOT NULL DEFAULT 0.5,
  amount_cents integer NOT NULL DEFAULT 10000,
  currency text NOT NULL DEFAULT 'ZAR',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','payable','paid','cancelled')),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_reseller_commissions_reseller ON public.reseller_commissions(reseller_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.resellers TO authenticated;
GRANT ALL ON public.resellers TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reseller_referrals TO authenticated;
GRANT ALL ON public.reseller_referrals TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reseller_commissions TO authenticated;
GRANT ALL ON public.reseller_commissions TO service_role;

CREATE OR REPLACE FUNCTION public.current_reseller_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.resellers WHERE user_id = auth.uid() AND status = 'active' LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_reseller()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid() AND ur.role::text = 'reseller'
  );
$$;

CREATE OR REPLACE FUNCTION public.reseller_owns_accommodation(_accommodation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.reseller_referrals r
    JOIN public.resellers s ON s.id = r.reseller_id
    WHERE r.accommodation_id = _accommodation_id AND s.user_id = auth.uid()
  );
$$;

REVOKE EXECUTE ON FUNCTION public.current_reseller_id() FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_reseller() FROM anon;
REVOKE EXECUTE ON FUNCTION public.reseller_owns_accommodation(uuid) FROM anon;

ALTER TABLE public.resellers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reseller_referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reseller_commissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "resellers view own" ON public.resellers FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_portfolio_admin());
CREATE POLICY "resellers update own" ON public.resellers FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.is_portfolio_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_portfolio_admin());
CREATE POLICY "resellers admin insert" ON public.resellers FOR INSERT TO authenticated
  WITH CHECK (public.is_portfolio_admin());
CREATE POLICY "resellers admin delete" ON public.resellers FOR DELETE TO authenticated
  USING (public.is_portfolio_admin());

CREATE POLICY "referrals view own" ON public.reseller_referrals FOR SELECT TO authenticated
  USING (reseller_id = public.current_reseller_id() OR public.is_portfolio_admin());
CREATE POLICY "referrals insert own" ON public.reseller_referrals FOR INSERT TO authenticated
  WITH CHECK (reseller_id = public.current_reseller_id() OR public.is_portfolio_admin());
CREATE POLICY "referrals update own" ON public.reseller_referrals FOR UPDATE TO authenticated
  USING (reseller_id = public.current_reseller_id() OR public.is_portfolio_admin())
  WITH CHECK (reseller_id = public.current_reseller_id() OR public.is_portfolio_admin());
CREATE POLICY "referrals admin delete" ON public.reseller_referrals FOR DELETE TO authenticated
  USING (public.is_portfolio_admin());

CREATE POLICY "commissions view own" ON public.reseller_commissions FOR SELECT TO authenticated
  USING (reseller_id = public.current_reseller_id() OR public.is_portfolio_admin());
CREATE POLICY "commissions admin write" ON public.reseller_commissions FOR ALL TO authenticated
  USING (public.is_portfolio_admin()) WITH CHECK (public.is_portfolio_admin());

CREATE TRIGGER resellers_set_updated_at BEFORE UPDATE ON public.resellers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER reseller_referrals_set_updated_at BEFORE UPDATE ON public.reseller_referrals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER reseller_commissions_set_updated_at BEFORE UPDATE ON public.reseller_commissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.placement_charges ALTER COLUMN amount_cents SET DEFAULT 20000;

CREATE OR REPLACE FUNCTION public.tg_placement_charge_commission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  ref record;
  rate numeric;
  sid uuid;
BEGIN
  IF NEW.accommodation_id IS NULL THEN RETURN NEW; END IF;
  SELECT r.id AS referral_id, r.reseller_id, s.commission_rate INTO ref
  FROM public.reseller_referrals r
  JOIN public.resellers s ON s.id = r.reseller_id
  WHERE r.accommodation_id = NEW.accommodation_id AND s.status = 'active'
  LIMIT 1;
  IF ref.reseller_id IS NULL THEN RETURN NEW; END IF;
  rate := COALESCE(ref.commission_rate, 0.5);
  SELECT a.student_id INTO sid FROM public.allocations a WHERE a.id = NEW.allocation_id;
  INSERT INTO public.reseller_commissions (
    reseller_id, referral_id, accommodation_id, placement_charge_id, allocation_id,
    student_id, gross_cents, rate, amount_cents, currency, status
  ) VALUES (
    ref.reseller_id, ref.referral_id, NEW.accommodation_id, NEW.id, NEW.allocation_id,
    sid, NEW.amount_cents, rate, ROUND(NEW.amount_cents * rate)::int, NEW.currency,
    CASE WHEN NEW.status = 'paid' THEN 'payable' ELSE 'pending' END
  ) ON CONFLICT (placement_charge_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER placement_charges_reseller_commission
AFTER INSERT ON public.placement_charges
FOR EACH ROW EXECUTE FUNCTION public.tg_placement_charge_commission();

CREATE OR REPLACE FUNCTION public.tg_placement_charge_commission_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'paid' AND COALESCE(OLD.status,'') <> 'paid' THEN
    UPDATE public.reseller_commissions SET status = 'payable'
    WHERE placement_charge_id = NEW.id AND status = 'pending';
  END IF;
  IF NEW.refunded_at IS NOT NULL AND OLD.refunded_at IS NULL THEN
    UPDATE public.reseller_commissions SET status = 'cancelled'
    WHERE placement_charge_id = NEW.id AND status <> 'paid';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER placement_charges_reseller_commission_status
AFTER UPDATE ON public.placement_charges
FOR EACH ROW EXECUTE FUNCTION public.tg_placement_charge_commission_status();