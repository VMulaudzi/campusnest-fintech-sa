ALTER TABLE public.platform_pricing ADD COLUMN IF NOT EXISTS percent_rate numeric;

INSERT INTO public.platform_pricing (key, label, description, amount_cents, percent_rate, currency, billing_interval, reseller_rate, tax_rate, tax_inclusive, active)
VALUES ('facility_fee', 'Facility management fee', 'Platform fee charged to the service provider on each completed, approved job invoice.', 0, 0.03, 'ZAR', 'per_invoice', 0, 0.15, true, true)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS platform_fee_percent numeric,
  ADD COLUMN IF NOT EXISTS platform_fee_amount numeric,
  ADD COLUMN IF NOT EXISTS provider_net_amount numeric;

CREATE OR REPLACE FUNCTION public.facility_fee_rate()
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT percent_rate FROM public.platform_pricing WHERE key = 'facility_fee' AND active), 0.03);
$$;

REVOKE EXECUTE ON FUNCTION public.facility_fee_rate() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.facility_fee_rate() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.tg_payment_request_platform_fee()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rate numeric;
BEGIN
  IF NEW.status IN ('approved', 'paid')
     AND (NEW.service_provider_id IS NOT NULL OR NEW.maintenance_request_id IS NOT NULL)
  THEN
    IF NEW.platform_fee_amount IS NULL OR TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
      v_rate := COALESCE(NEW.platform_fee_percent, public.facility_fee_rate());
      NEW.platform_fee_percent := v_rate;
      NEW.platform_fee_amount := ROUND(COALESCE(NEW.total, NEW.amount, 0) * v_rate, 2);
      NEW.provider_net_amount := ROUND(COALESCE(NEW.total, NEW.amount, 0) - NEW.platform_fee_amount, 2);
    END IF;
  ELSIF NEW.status IN ('declined', 'rejected', 'cancelled') THEN
    NEW.platform_fee_amount := NULL;
    NEW.provider_net_amount := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tg_payment_request_platform_fee ON public.payment_requests;
CREATE TRIGGER tg_payment_request_platform_fee
BEFORE INSERT OR UPDATE ON public.payment_requests
FOR EACH ROW EXECUTE FUNCTION public.tg_payment_request_platform_fee();

UPDATE public.payment_requests
SET platform_fee_percent = public.facility_fee_rate(),
    platform_fee_amount = ROUND(COALESCE(total, amount, 0) * public.facility_fee_rate(), 2),
    provider_net_amount = ROUND(COALESCE(total, amount, 0) - ROUND(COALESCE(total, amount, 0) * public.facility_fee_rate(), 2), 2)
WHERE status IN ('approved', 'paid')
  AND (service_provider_id IS NOT NULL OR maintenance_request_id IS NOT NULL)
  AND platform_fee_amount IS NULL;