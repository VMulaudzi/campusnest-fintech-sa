CREATE OR REPLACE FUNCTION public.provider_bursary_overview()
RETURNS TABLE (
  accommodation_id uuid,
  accommodation_name text,
  student_id uuid,
  student_name text,
  room_label text,
  funder_name text,
  academic_year integer,
  bursary_status text,
  bursary_accommodation_amount numeric,
  disbursed_paid numeric,
  disbursed_pending numeric,
  invoiced numeric,
  received numeric
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH mine AS (
    SELECT a.id, a.name
    FROM public.accommodations a
    WHERE public.has_role(auth.uid(), 'super_admin')
       OR (public.has_role(auth.uid(), 'accommodation_provider') AND a.owner_user_id = auth.uid())
  ),
  res AS (
    SELECT DISTINCT m.id AS acc_id, m.name AS acc_name, al.student_id,
           (r.room_number || COALESCE(al.bed_label, '')) AS room_label
    FROM public.allocations al
    JOIN public.rooms r ON r.id = al.room_id
    JOIN mine m ON m.id = r.accommodation_id
    WHERE al.status IN ('active', 'pending')
  )
  SELECT
    res.acc_id,
    res.acc_name,
    res.student_id,
    TRIM(COALESCE(s.first_name, '') || ' ' || COALESCE(s.last_name, '')),
    res.room_label,
    f.name,
    b.academic_year,
    b.status,
    COALESCE(b.accommodation_amount, 0),
    COALESCE((SELECT SUM(d.amount) FROM public.disbursements d
              WHERE d.student_id = res.student_id AND d.category = 'accommodation' AND d.status = 'paid'), 0),
    COALESCE((SELECT SUM(d.amount) FROM public.disbursements d
              WHERE d.student_id = res.student_id AND d.category = 'accommodation' AND d.status = 'pending'), 0),
    COALESCE((SELECT SUM(i.amount) FROM public.invoices i
              WHERE i.student_id = res.student_id AND i.accommodation_id = res.acc_id), 0),
    COALESCE((SELECT SUM(i.amount_paid) FROM public.invoices i
              WHERE i.student_id = res.student_id AND i.accommodation_id = res.acc_id), 0)
  FROM res
  JOIN public.students s ON s.id = res.student_id
  LEFT JOIN LATERAL (
    SELECT bb.* FROM public.bursaries bb
    WHERE bb.student_id = res.student_id
    ORDER BY bb.academic_year DESC NULLS LAST, bb.created_at DESC
    LIMIT 1
  ) b ON TRUE
  LEFT JOIN public.funders f ON f.id = b.funder_id
$$;

REVOKE ALL ON FUNCTION public.provider_bursary_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.provider_bursary_overview() TO authenticated;