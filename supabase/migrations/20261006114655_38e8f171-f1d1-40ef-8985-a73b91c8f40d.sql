DROP POLICY IF EXISTS "Admins manage pricing" ON public.platform_pricing;
CREATE POLICY "Super admins manage pricing" ON public.platform_pricing FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE OR REPLACE FUNCTION public.reseller_buildings()
RETURNS TABLE (referral_id uuid, accommodation_id uuid, name text, address text, total_rooms integer,
  accreditation_status text, photo text, active_students bigint, month_commission_cents bigint, total_commission_cents bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id, a.id, a.name, a.address, a.total_rooms, a.accreditation_status::text,
    (a.photos)[1],
    (SELECT count(*) FROM allocations al JOIN rooms ro ON ro.id = al.room_id
      WHERE ro.accommodation_id = a.id AND al.status = 'active'),
    (SELECT coalesce(sum(c.amount_cents),0) FROM reseller_commissions c
      WHERE c.reseller_id = r.reseller_id AND c.accommodation_id = a.id
        AND date_trunc('month', coalesce(c.period_start, c.created_at)) = date_trunc('month', now())),
    (SELECT coalesce(sum(c.amount_cents),0) FROM reseller_commissions c
      WHERE c.reseller_id = r.reseller_id AND c.accommodation_id = a.id)
  FROM reseller_referrals r
  JOIN accommodations a ON a.id = r.accommodation_id
  WHERE r.reseller_id = public.current_reseller_id();
$$;
REVOKE ALL ON FUNCTION public.reseller_buildings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reseller_buildings() TO authenticated;