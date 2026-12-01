CREATE TABLE public.referral_clicks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  target text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_referral_clicks_code ON public.referral_clicks (code, created_at DESC);

GRANT SELECT ON public.referral_clicks TO authenticated;
GRANT ALL ON public.referral_clicks TO service_role;

ALTER TABLE public.referral_clicks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "clicks view own" ON public.referral_clicks
  FOR SELECT TO authenticated
  USING (
    public.is_portfolio_admin()
    OR EXISTS (
      SELECT 1 FROM public.resellers r
      WHERE r.id = public.current_reseller_id() AND r.code = referral_clicks.code
    )
  );

-- Public, rate-shaped click logger. No PII, only a known reseller code is accepted.
CREATE OR REPLACE FUNCTION public.record_referral_click(_code text, _target text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
BEGIN
  SELECT code INTO v_code FROM public.resellers
   WHERE upper(code) = upper(trim(_code)) AND status = 'active';
  IF v_code IS NULL THEN
    RETURN;
  END IF;
  INSERT INTO public.referral_clicks (code, target)
  VALUES (v_code, left(coalesce(_target, ''), 200));
END;
$$;

REVOKE ALL ON FUNCTION public.record_referral_click(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_referral_click(text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.reseller_referral_analytics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reseller uuid;
  v_code text;
  v_clicks int := 0;
  v_signups int := 0;
  v_approvals int := 0;
  v_pending int := 0;
  v_trend jsonb := '[]'::jsonb;
BEGIN
  v_reseller := public.current_reseller_id();
  IF v_reseller IS NULL THEN
    RAISE EXCEPTION 'Your account is not set up as an active reseller.';
  END IF;

  SELECT code INTO v_code FROM public.resellers WHERE id = v_reseller;

  IF v_code IS NOT NULL THEN
    SELECT count(*) INTO v_clicks FROM public.referral_clicks WHERE code = v_code;

    SELECT coalesce(jsonb_agg(t ORDER BY t->>'day'), '[]'::jsonb) INTO v_trend
    FROM (
      SELECT jsonb_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'clicks', count(c.id)) AS t,
             d.day
      FROM generate_series((current_date - interval '29 days')::date, current_date, interval '1 day') AS d(day)
      LEFT JOIN public.referral_clicks c
        ON c.code = v_code AND c.created_at::date = d.day::date
      GROUP BY d.day
    ) s;
  END IF;

  SELECT count(*) INTO v_signups FROM public.reseller_referrals WHERE reseller_id = v_reseller;

  SELECT count(*) INTO v_approvals
  FROM public.reseller_referrals
  WHERE reseller_id = v_reseller AND (status = 'active' OR accommodation_id IS NOT NULL);

  SELECT count(*) INTO v_pending
  FROM public.reseller_referrals
  WHERE reseller_id = v_reseller AND status IN ('invited', 'signed_up') AND accommodation_id IS NULL;

  RETURN jsonb_build_object(
    'code', v_code,
    'clicks', v_clicks,
    'signups', v_signups,
    'approvals', v_approvals,
    'pending', v_pending,
    'signup_rate', CASE WHEN v_clicks > 0 THEN round((v_signups::numeric / v_clicks) * 100, 1) ELSE NULL END,
    'approval_rate', CASE WHEN v_signups > 0 THEN round((v_approvals::numeric / v_signups) * 100, 1) ELSE NULL END,
    'conversion_rate', CASE WHEN v_clicks > 0 THEN round((v_approvals::numeric / v_clicks) * 100, 1) ELSE NULL END,
    'trend', v_trend
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reseller_referral_analytics() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reseller_referral_analytics() TO authenticated;