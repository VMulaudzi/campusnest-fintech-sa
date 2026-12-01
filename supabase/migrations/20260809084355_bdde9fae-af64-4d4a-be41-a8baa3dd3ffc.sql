-- 1. Track which reseller placed a student ---------------------------------
ALTER TABLE public.allocations
  ADD COLUMN IF NOT EXISTS placed_by_reseller_id uuid REFERENCES public.resellers(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.tg_allocation_placing_reseller()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.placed_by_reseller_id IS NULL THEN
    NEW.placed_by_reseller_id := public.current_reseller_id();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS allocations_placing_reseller ON public.allocations;
CREATE TRIGGER allocations_placing_reseller
BEFORE INSERT ON public.allocations
FOR EACH ROW EXECUTE FUNCTION public.tg_allocation_placing_reseller();

-- 2. Widen commission kinds -------------------------------------------------
ALTER TABLE public.reseller_commissions
  ADD COLUMN IF NOT EXISTS self_assessment_purchase_id uuid REFERENCES public.self_assessment_purchases(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS period_start timestamptz;

ALTER TABLE public.reseller_commissions DROP CONSTRAINT IF EXISTS reseller_commissions_kind_check;
ALTER TABLE public.reseller_commissions ADD CONSTRAINT reseller_commissions_kind_check
  CHECK (kind IN ('placement','provider_conversion','self_assessment','subscription','bonus','adjustment'));

CREATE UNIQUE INDEX IF NOT EXISTS reseller_commissions_self_assessment_unique
  ON public.reseller_commissions (self_assessment_purchase_id)
  WHERE kind = 'self_assessment';

CREATE UNIQUE INDEX IF NOT EXISTS reseller_commissions_subscription_period_unique
  ON public.reseller_commissions (subscription_id, period_start)
  WHERE kind = 'subscription';

-- 3. Fixed programme rates --------------------------------------------------
CREATE OR REPLACE FUNCTION public.reseller_rate(_kind text)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE _kind
    WHEN 'self_assessment' THEN 0.5
    WHEN 'placement' THEN 0.5
    WHEN 'subscription' THEN 0.4
    ELSE 0.5
  END;
$$;
REVOKE EXECUTE ON FUNCTION public.reseller_rate(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.reseller_rate(text) TO authenticated, service_role;

-- Signing reseller of a residence
CREATE OR REPLACE FUNCTION public.signing_reseller(_accommodation_id uuid)
RETURNS TABLE (reseller_id uuid, referral_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.reseller_id, r.id
  FROM public.reseller_referrals r
  JOIN public.resellers s ON s.id = r.reseller_id
  WHERE r.accommodation_id = _accommodation_id AND s.status = 'active'
  LIMIT 1;
$$;
REVOKE EXECUTE ON FUNCTION public.signing_reseller(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.signing_reseller(uuid) TO authenticated, service_role;

-- 4. Placement: credit the reseller who allocated the student ---------------
CREATE OR REPLACE FUNCTION public.tg_placement_charge_commission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_reseller uuid;
  v_referral uuid;
  v_rate numeric := public.reseller_rate('placement');
  sid uuid;
BEGIN
  IF NEW.accommodation_id IS NULL THEN RETURN NEW; END IF;

  SELECT a.student_id, a.placed_by_reseller_id INTO sid, v_reseller
  FROM public.allocations a WHERE a.id = NEW.allocation_id;

  IF v_reseller IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.resellers s WHERE s.id = v_reseller AND s.status = 'active') THEN
      v_reseller := NULL;
    END IF;
  END IF;

  IF v_reseller IS NULL THEN
    SELECT sr.reseller_id, sr.referral_id INTO v_reseller, v_referral
    FROM public.signing_reseller(NEW.accommodation_id) sr;
  ELSE
    SELECT r.id INTO v_referral FROM public.reseller_referrals r
    WHERE r.reseller_id = v_reseller AND r.accommodation_id = NEW.accommodation_id LIMIT 1;
  END IF;

  IF v_reseller IS NULL THEN RETURN NEW; END IF;

  INSERT INTO public.reseller_commissions (
    reseller_id, referral_id, accommodation_id, placement_charge_id, allocation_id,
    student_id, gross_cents, rate, amount_cents, currency, status, kind, note
  ) VALUES (
    v_reseller, v_referral, NEW.accommodation_id, NEW.id, NEW.allocation_id,
    sid, NEW.amount_cents, v_rate, ROUND(NEW.amount_cents * v_rate)::int, NEW.currency,
    CASE WHEN NEW.status = 'paid' THEN 'payable' ELSE 'pending' END,
    'placement', 'Student placement fee'
  ) ON CONFLICT (placement_charge_id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- 5. Self-assessment: locked to the signing reseller ------------------------
CREATE OR REPLACE FUNCTION public.tg_self_assessment_commission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_reseller uuid;
  v_referral uuid;
  v_acc uuid;
  v_rate numeric := public.reseller_rate('self_assessment');
  v_gross int := COALESCE(NEW.amount_cents, 50000);
BEGIN
  IF NEW.refunded_at IS NOT NULL THEN
    UPDATE public.reseller_commissions
       SET status = 'cancelled', note = 'Self-assessment refunded'
     WHERE self_assessment_purchase_id = NEW.id AND kind = 'self_assessment' AND status <> 'paid';
    RETURN NEW;
  END IF;

  IF COALESCE(NEW.status,'') NOT IN ('completed','paid') THEN RETURN NEW; END IF;

  SELECT r.accommodation_id, r.reseller_id, r.id INTO v_acc, v_reseller, v_referral
  FROM public.reseller_referrals r
  JOIN public.resellers s ON s.id = r.reseller_id AND s.status = 'active'
  JOIN public.accommodations a ON a.id = r.accommodation_id
  WHERE a.owner_user_id = NEW.user_id
  LIMIT 1;

  IF v_reseller IS NULL THEN RETURN NEW; END IF;

  INSERT INTO public.reseller_commissions (
    reseller_id, referral_id, accommodation_id, self_assessment_purchase_id,
    gross_cents, rate, amount_cents, currency, status, kind, note
  ) VALUES (
    v_reseller, v_referral, v_acc, NEW.id,
    v_gross, v_rate, ROUND(v_gross * v_rate)::int, COALESCE(NEW.currency,'ZAR'), 'payable',
    'self_assessment', 'Self-assessment purchased by the residence you signed up'
  ) ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS self_assessment_reseller_commission ON public.self_assessment_purchases;
CREATE TRIGGER self_assessment_reseller_commission
AFTER INSERT OR UPDATE ON public.self_assessment_purchases
FOR EACH ROW EXECUTE FUNCTION public.tg_self_assessment_commission();

-- 6. Monthly property-management subscription: locked to signing reseller ---
CREATE OR REPLACE FUNCTION public.tg_subscription_commission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_reseller uuid;
  v_referral uuid;
  v_acc uuid;
  v_rate numeric := public.reseller_rate('subscription');
  v_period timestamptz := COALESCE(NEW.current_period_start, date_trunc('month', now()));
  v_gross int;
BEGIN
  IF NEW.price_id IS DISTINCT FROM 'building_monthly' THEN RETURN NEW; END IF;

  IF NEW.status NOT IN ('active','trialing') THEN
    UPDATE public.reseller_commissions
       SET status = 'cancelled', note = 'Subscription ' || NEW.status
     WHERE subscription_id = NEW.id AND kind = 'subscription'
       AND status = 'pending';
    RETURN NEW;
  END IF;

  SELECT r.accommodation_id, r.reseller_id, r.id INTO v_acc, v_reseller, v_referral
  FROM public.reseller_referrals r
  JOIN public.resellers s ON s.id = r.reseller_id AND s.status = 'active'
  JOIN public.accommodations a ON a.id = r.accommodation_id
  WHERE a.owner_user_id = NEW.user_id
  LIMIT 1;

  IF v_reseller IS NULL THEN RETURN NEW; END IF;

  v_gross := 70000 * GREATEST(COALESCE(NEW.quantity, 1), 1);

  INSERT INTO public.reseller_commissions (
    reseller_id, referral_id, accommodation_id, subscription_id, period_start,
    gross_cents, rate, amount_cents, currency, status, kind, note
  ) VALUES (
    v_reseller, v_referral, v_acc, NEW.id, v_period,
    v_gross, v_rate, ROUND(v_gross * v_rate)::int, 'ZAR', 'payable',
    'subscription', 'Monthly property management subscription'
  ) ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS subscriptions_reseller_commission ON public.subscriptions;
CREATE TRIGGER subscriptions_reseller_commission
AFTER INSERT OR UPDATE ON public.subscriptions
FOR EACH ROW EXECUTE FUNCTION public.tg_subscription_commission();

-- 7. Bring existing placement records onto the R200 / 50% rule --------------
UPDATE public.placement_charges SET amount_cents = 20000
 WHERE amount_cents <> 20000 AND status <> 'paid';

UPDATE public.reseller_commissions
   SET gross_cents = 20000, rate = 0.5, amount_cents = 10000
 WHERE kind = 'placement' AND status IN ('pending','payable');