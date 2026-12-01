create or replace function public.revenue_overview()
returns table (
  month date,
  stream text,
  institution text,
  amount_cents bigint,
  txn_count int
)
language sql
stable
security definer
set search_path = public
as $$
  with allowed as (
    select public.has_role(auth.uid(), 'super_admin')
        or public.has_role(auth.uid(), 'finance_officer')
        or public.has_role(auth.uid(), 'manager') as ok
  ),
  placements as (
    select date_trunc('month', coalesce(pc.paid_at, pc.created_at))::date as month,
           'placement_once'::text as stream,
           coalesce(u.name, 'Unlinked') as institution,
           sum(pc.amount_cents)::bigint as amount_cents,
           count(*)::int as txn_count
      from public.placement_charges pc
      left join public.accommodations a on a.id = pc.accommodation_id
      left join public.campuses c on c.id = a.campus_id
      left join public.universities u on u.id = c.university_id
     where pc.status = 'paid'
     group by 1, 3
  ),
  assessments as (
    select date_trunc('month', sp.created_at)::date,
           'self_assessment'::text,
           'Providers'::text,
           sum(sp.amount_cents)::bigint,
           count(*)::int
      from public.self_assessment_purchases sp
     where sp.status in ('paid','completed')
     group by 1
  ),
  whatsapp as (
    select date_trunc('month', wp.created_at)::date,
           'whatsapp_credits'::text,
           'Landlords'::text,
           sum(wp.amount_cents)::bigint,
           count(*)::int
      from public.whatsapp_credit_purchases wp
     where wp.status in ('paid','completed')
     group by 1
  ),
  subs as (
    select date_trunc('month', s.current_period_start)::date,
           'building_monthly'::text,
           'Landlords'::text,
           (sum(coalesce(s.quantity, 1)) * public.pricing_amount('building_monthly'))::bigint,
           count(*)::int
      from public.subscriptions s
     where s.status in ('active','trialing','past_due')
       and s.current_period_start is not null
     group by 1
  ),
  rows as (
    select * from placements
    union all select * from assessments
    union all select * from whatsapp
    union all select * from subs
  )
  select r.month, r.stream, r.institution, r.amount_cents, r.txn_count
    from rows r
   cross join allowed
   where allowed.ok
   order by r.month desc, r.stream;
$$;

grant execute on function public.revenue_overview() to authenticated;