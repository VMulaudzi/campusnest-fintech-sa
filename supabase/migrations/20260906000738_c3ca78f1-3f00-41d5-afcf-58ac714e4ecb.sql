CREATE OR REPLACE FUNCTION public.reseller_ledger()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_reseller uuid;
  v_entries jsonb;
  v_totals jsonb;
BEGIN
  v_reseller := public.current_reseller_id();
  IF v_reseller IS NULL THEN
    RAISE EXCEPTION 'Your account is not set up as an active reseller.';
  END IF;

  SELECT coalesce(jsonb_agg(e ORDER BY e.created_at DESC), '[]'::jsonb) INTO v_entries
  FROM (
    SELECT c.created_at,
           jsonb_build_object(
             'id', c.id,
             'kind', c.kind,
             'status', c.status,
             'amount_cents', c.amount_cents,
             'gross_cents', c.gross_cents,
             'rate', c.rate,
             'currency', c.currency,
             'note', c.note,
             'created_at', c.created_at,
             'paid_at', c.paid_at,
             'company', COALESCE(pa.company_name, rr.company_name, a.name),
             'student', nullif(btrim(concat_ws(' ', st.first_name, st.last_name)), ''),
             'history', (
               SELECT coalesce(jsonb_agg(jsonb_build_object(
                        'to_status', ev.to_status,
                        'from_status', ev.from_status,
                        'note', ev.note,
                        'created_at', ev.created_at
                      ) ORDER BY ev.created_at), '[]'::jsonb)
               FROM public.reseller_commission_events ev
               WHERE ev.commission_id = c.id
             )
           ) AS e
    FROM public.reseller_commissions c
    LEFT JOIN public.provider_applications pa ON pa.id = c.provider_application_id
    LEFT JOIN public.reseller_referrals rr ON rr.id = c.referral_id
    LEFT JOIN public.accommodations a ON a.id = c.accommodation_id
    LEFT JOIN public.students st ON st.id = c.student_id
    WHERE c.reseller_id = v_reseller
  ) s;

  SELECT jsonb_build_object(
           'pending', coalesce(sum(amount_cents) FILTER (WHERE status = 'pending'), 0),
           'payable', coalesce(sum(amount_cents) FILTER (WHERE status = 'payable'), 0),
           'paid', coalesce(sum(amount_cents) FILTER (WHERE status = 'paid'), 0),
           'cancelled', coalesce(sum(amount_cents) FILTER (WHERE status = 'cancelled'), 0),
           'conversions', count(*) FILTER (WHERE kind = 'provider_conversion' AND status <> 'cancelled'),
           'placements', count(*) FILTER (WHERE kind = 'placement' AND status <> 'cancelled')
         ) INTO v_totals
  FROM public.reseller_commissions WHERE reseller_id = v_reseller;

  RETURN jsonb_build_object('entries', v_entries, 'totals', v_totals);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.platform_usage_overview(date, date) TO authenticated;