CREATE TABLE public.payment_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_request_id uuid NOT NULL REFERENCES public.payment_requests(id) ON DELETE CASCADE,
  reference text,
  payee_name text,
  service_provider_id uuid REFERENCES public.service_providers(id) ON DELETE SET NULL,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  amount_cents bigint NOT NULL DEFAULT 0,
  payout_date date NOT NULL DEFAULT (now()::date + 7),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','paid','cancelled')),
  paid_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX payment_payouts_request_key ON public.payment_payouts(payment_request_id);
CREATE INDEX idx_payment_payouts_status_date ON public.payment_payouts(status, payout_date);

GRANT SELECT, UPDATE ON public.payment_payouts TO authenticated;
GRANT ALL ON public.payment_payouts TO service_role;

ALTER TABLE public.payment_payouts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "finance reads payouts" ON public.payment_payouts
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'finance_officer'::app_role)
    OR public.has_role(auth.uid(), 'manager'::app_role)
    OR public.has_role(auth.uid(), 'payment_approver'::app_role)
  );

CREATE POLICY "finance updates payouts" ON public.payment_payouts
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'finance_officer'::app_role)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'finance_officer'::app_role)
  );

CREATE TRIGGER trg_payment_payouts_touch
  BEFORE UPDATE ON public.payment_payouts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.tg_payment_request_payout()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _payee text;
BEGIN
  IF NEW.status = 'approved' AND COALESCE(OLD.status, '') <> 'approved' THEN
    SELECT sp.name INTO _payee FROM public.service_providers sp WHERE sp.id = NEW.service_provider_id;
    INSERT INTO public.payment_payouts (
      payment_request_id, reference, payee_name, service_provider_id, accommodation_id,
      amount_cents, payout_date, status
    ) VALUES (
      NEW.id, NEW.reference, COALESCE(_payee, NEW.requester_name), NEW.service_provider_id, NEW.accommodation_id,
      round(COALESCE(NEW.total, NEW.amount + NEW.vat_amount, 0) * 100)::bigint,
      COALESCE(NEW.payment_due_date, (COALESCE(NEW.approved_at, now())::date + 7)),
      'scheduled'
    )
    ON CONFLICT (payment_request_id) DO UPDATE
      SET status = CASE WHEN public.payment_payouts.status = 'cancelled' THEN 'scheduled' ELSE public.payment_payouts.status END,
          updated_at = now();
  ELSIF NEW.status = 'paid' AND COALESCE(OLD.status, '') <> 'paid' THEN
    UPDATE public.payment_payouts
      SET status = 'paid', paid_at = COALESCE(NEW.paid_at, now()), updated_at = now()
      WHERE payment_request_id = NEW.id;
  ELSIF NEW.status = 'rejected' AND COALESCE(OLD.status, '') <> 'rejected' THEN
    UPDATE public.payment_payouts
      SET status = 'cancelled', updated_at = now()
      WHERE payment_request_id = NEW.id AND status <> 'paid';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_payment_request_payout() FROM anon, authenticated, PUBLIC;

CREATE TRIGGER trg_payment_request_payout
  AFTER UPDATE OF status ON public.payment_requests
  FOR EACH ROW EXECUTE FUNCTION public.tg_payment_request_payout();

INSERT INTO public.payment_payouts (
  payment_request_id, reference, payee_name, service_provider_id, accommodation_id,
  amount_cents, payout_date, status, paid_at
)
SELECT pr.id, pr.reference, COALESCE(sp.name, pr.requester_name), pr.service_provider_id, pr.accommodation_id,
       round(COALESCE(pr.total, 0) * 100)::bigint,
       COALESCE(pr.payment_due_date, (COALESCE(pr.approved_at, pr.created_at)::date + 7)),
       CASE WHEN pr.status = 'paid' THEN 'paid' ELSE 'scheduled' END,
       pr.paid_at
FROM public.payment_requests pr
LEFT JOIN public.service_providers sp ON sp.id = pr.service_provider_id
WHERE pr.status IN ('approved', 'paid')
ON CONFLICT (payment_request_id) DO NOTHING;