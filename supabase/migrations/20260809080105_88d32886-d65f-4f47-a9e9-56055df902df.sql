CREATE OR REPLACE FUNCTION public.reseller_students()
RETURNS TABLE (
  allocation_id uuid,
  student_id uuid,
  student_name text,
  accommodation_id uuid,
  accommodation_name text,
  room_number text,
  bed_label text,
  lease_start date,
  allocation_status text,
  charge_status text,
  commission_cents integer,
  commission_status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    a.id,
    s.id,
    (s.first_name || ' ' || s.last_name),
    acc.id,
    acc.name,
    r.room_number,
    a.bed_label,
    a.lease_start,
    a.status::text,
    pc.status,
    rc.amount_cents,
    rc.status
  FROM public.reseller_referrals rr
  JOIN public.resellers res ON res.id = rr.reseller_id
  JOIN public.accommodations acc ON acc.id = rr.accommodation_id
  JOIN public.rooms r ON r.accommodation_id = acc.id
  JOIN public.allocations a ON a.room_id = r.id
  JOIN public.students s ON s.id = a.student_id
  LEFT JOIN public.placement_charges pc ON pc.allocation_id = a.id
  LEFT JOIN public.reseller_commissions rc ON rc.allocation_id = a.id AND rc.reseller_id = res.id
  WHERE res.user_id = auth.uid()
  ORDER BY a.lease_start DESC NULLS LAST;
$$;

REVOKE EXECUTE ON FUNCTION public.reseller_students() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.reseller_students() TO authenticated;