create or replace function public.university_portal_metrics()
returns table (
  university_id uuid,
  campus_count int,
  residence_count int,
  application_count int,
  pending_count int,
  rent_payment_count int,
  rent_paid_amount numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select u.id,
    (select count(*)::int from public.campuses c where c.university_id = u.id),
    (select count(*)::int
       from public.accommodations a
       join public.campuses c on c.id = a.campus_id
      where c.university_id = u.id),
    (select count(*)::int
       from public.applications ap
       left join public.students s on s.id = ap.student_id
       left join public.accommodations acc on acc.id = ap.accommodation_id
       left join public.accommodations pacc on pacc.id = ap.preferred_accommodation_id
      where exists (
        select 1 from public.campuses cc
         where cc.university_id = u.id
           and cc.id in (s.campus_id, acc.campus_id, pacc.campus_id, ap.preferred_campus_id))),
    (select count(*)::int
       from public.applications ap
       left join public.students s on s.id = ap.student_id
       left join public.accommodations acc on acc.id = ap.accommodation_id
       left join public.accommodations pacc on pacc.id = ap.preferred_accommodation_id
      where ap.status in ('submitted','under_review','waitlisted')
        and exists (
        select 1 from public.campuses cc
         where cc.university_id = u.id
           and cc.id in (s.campus_id, acc.campus_id, pacc.campus_id, ap.preferred_campus_id))),
    (select count(*)::int
       from public.rent_payments rp
       join public.invoices i on i.id = rp.invoice_id
       join public.accommodations a on a.id = i.accommodation_id
       join public.campuses c on c.id = a.campus_id
      where c.university_id = u.id and rp.status = 'paid'),
    coalesce((select sum(rp.amount)
       from public.rent_payments rp
       join public.invoices i on i.id = rp.invoice_id
       join public.accommodations a on a.id = i.accommodation_id
       join public.campuses c on c.id = a.campus_id
      where c.university_id = u.id and rp.status = 'paid'), 0)
  from public.universities u
  where public.can_manage_university(u.id);
$$;

grant execute on function public.university_portal_metrics() to authenticated;