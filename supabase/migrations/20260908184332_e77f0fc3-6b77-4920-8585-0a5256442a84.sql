CREATE TABLE IF NOT EXISTS public.pay_fee_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  scope_type text NOT NULL DEFAULT 'global' CHECK (scope_type IN ('global','funder','university','programme','category','merchant')),
  funder_id uuid REFERENCES public.funders(id) ON DELETE CASCADE,
  university_id uuid REFERENCES public.universities(id) ON DELETE CASCADE,
  programme_code text,
  category text CHECK (category IS NULL OR category IN ('accommodation','living','transport','tuition','books','other')),
  merchant_id uuid REFERENCES public.pay_merchants(id) ON DELETE CASCADE,
  fee_type text NOT NULL DEFAULT 'percentage' CHECK (fee_type IN ('percentage','fixed','none','waived')),
  fee_value numeric NOT NULL DEFAULT 0,
  fee_payer text NOT NULL DEFAULT 'recipient' CHECK (fee_payer IN ('recipient','funder','waived')),
  min_amount numeric,
  max_amount numeric,
  vat_treatment text NOT NULL DEFAULT 'inclusive' CHECK (vat_treatment IN ('inclusive','exclusive','exempt')),
  effective_from date NOT NULL DEFAULT current_date,
  effective_to date,
  priority integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_fee_rules TO authenticated;
GRANT ALL ON public.pay_fee_rules TO service_role;
ALTER TABLE public.pay_fee_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pay_fee_rules admin manage" ON public.pay_fee_rules
  FOR ALL TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin'))
  WITH CHECK (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin'));

CREATE POLICY "pay_fee_rules funder reads own" ON public.pay_fee_rules
  FOR SELECT TO authenticated
  USING (funder_id IS NOT NULL AND public.owns_funder(funder_id));

CREATE TRIGGER pay_fee_rules_set_updated_at
  BEFORE UPDATE ON public.pay_fee_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.pay_fee_rule_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid REFERENCES public.pay_fee_rules(id) ON DELETE SET NULL,
  action text NOT NULL,
  old_rule jsonb,
  new_rule jsonb,
  reason text,
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.pay_fee_rule_audit TO authenticated;
GRANT ALL ON public.pay_fee_rule_audit TO service_role;
ALTER TABLE public.pay_fee_rule_audit ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pay_fee_rule_audit admin reads" ON public.pay_fee_rule_audit
  FOR SELECT TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin'));

CREATE POLICY "pay_fee_rule_audit admin writes" ON public.pay_fee_rule_audit
  FOR INSERT TO authenticated
  WITH CHECK (public.is_portfolio_admin() OR public.has_role(auth.uid(),'grow_link_admin'));

CREATE OR REPLACE FUNCTION public.pay_resolve_fee(
  _amount numeric,
  _funder_id uuid DEFAULT NULL,
  _university_id uuid DEFAULT NULL,
  _programme_code text DEFAULT NULL,
  _category text DEFAULT NULL,
  _merchant_id uuid DEFAULT NULL,
  _on date DEFAULT current_date
)
RETURNS TABLE (rule_id uuid, fee_rate numeric, fee_amount numeric, fee_payer text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE r public.pay_fee_rules%ROWTYPE;
        amt numeric := coalesce(_amount, 0);
        fee numeric := 0;
BEGIN
  SELECT * INTO r FROM public.pay_fee_rules f
  WHERE f.is_active
    AND f.effective_from <= _on
    AND (f.effective_to IS NULL OR f.effective_to >= _on)
    AND (f.funder_id IS NULL OR f.funder_id = _funder_id)
    AND (f.university_id IS NULL OR f.university_id = _university_id)
    AND (f.programme_code IS NULL OR f.programme_code = _programme_code)
    AND (f.category IS NULL OR f.category = _category)
    AND (f.merchant_id IS NULL OR f.merchant_id = _merchant_id)
    AND (f.min_amount IS NULL OR amt >= f.min_amount)
    AND (f.max_amount IS NULL OR amt <= f.max_amount)
  ORDER BY f.priority DESC,
    (f.merchant_id IS NOT NULL)::int DESC,
    (f.programme_code IS NOT NULL)::int DESC,
    (f.category IS NOT NULL)::int DESC,
    (f.funder_id IS NOT NULL)::int DESC,
    (f.university_id IS NOT NULL)::int DESC,
    f.effective_from DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT NULL::uuid, 0::numeric, 0::numeric, 'waived'::text;
    RETURN;
  END IF;

  IF r.fee_type = 'percentage' THEN
    fee := round(amt * (r.fee_value / 100.0), 2);
  ELSIF r.fee_type = 'fixed' THEN
    fee := round(r.fee_value, 2);
  ELSE
    fee := 0;
  END IF;

  IF r.fee_payer = 'waived' OR r.fee_type = 'waived' OR r.fee_type = 'none' THEN
    fee := 0;
  END IF;

  RETURN QUERY SELECT r.id,
    CASE WHEN amt > 0 THEN round(fee / amt * 100.0, 4) ELSE 0 END,
    fee,
    CASE WHEN fee = 0 THEN 'waived' ELSE r.fee_payer END;
END;
$$;

REVOKE ALL ON FUNCTION public.pay_resolve_fee(numeric, uuid, uuid, text, text, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_resolve_fee(numeric, uuid, uuid, text, text, uuid, date) TO authenticated, service_role;