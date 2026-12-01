CREATE TABLE public.pay_bank_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_name text NOT NULL,
  mode text NOT NULL DEFAULT 'simulated' CHECK (mode IN ('simulated','live')),
  status text NOT NULL DEFAULT 'not_connected' CHECK (status IN ('not_connected','pending','connected','suspended')),
  contact_name text,
  contact_email text,
  api_base_url text,
  settlement_account_last4 text,
  notes text,
  last_tested_at timestamptz,
  last_test_result text,
  is_active boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_bank_partners TO authenticated;
GRANT ALL ON public.pay_bank_partners TO service_role;

ALTER TABLE public.pay_bank_partners ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Pay operators view bank partners"
ON public.pay_bank_partners FOR SELECT TO authenticated
USING (public.is_pay_operator() OR public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Pay operators manage bank partners"
ON public.pay_bank_partners FOR ALL TO authenticated
USING (public.is_pay_operator() OR public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (public.is_pay_operator() OR public.has_role(auth.uid(), 'super_admin'));

CREATE TRIGGER update_pay_bank_partners_updated_at
BEFORE UPDATE ON public.pay_bank_partners
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();