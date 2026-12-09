create or replace function public.close_maintenance_request(_request_id uuid, _reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  allowed boolean := false;
begin
  select * into r from public.maintenance_requests where id = _request_id;
  if not found then
    raise exception 'Maintenance request not found';
  end if;
  if r.status in ('cancelled', 'paid') then
    raise exception 'This issue is already closed';
  end if;

  if public.has_role(auth.uid(), 'super_admin') or public.has_role(auth.uid(), 'manager') then
    allowed := true;
  elsif r.accommodation_id is not null and public.owns_accommodation(r.accommodation_id) then
    allowed := true;
  elsif exists (
    select 1 from public.provider_team_members tm
    join public.accommodations a on a.owner_id = tm.owner_user_id
    where tm.member_user_id = auth.uid() and tm.status = 'active' and a.id = r.accommodation_id
  ) then
    allowed := true;
  elsif r.student_id is not null and r.student_id = public.current_student_id() then
    allowed := true;
  end if;

  if not allowed then
    raise exception 'You are not allowed to close this issue';
  end if;

  update public.maintenance_requests
  set status = 'cancelled',
      completed_at = coalesce(completed_at, now())
  where id = _request_id;

  insert into public.maintenance_request_audit (request_id, action, actor_user_id, actor_email, summary, old_value, new_value)
  values (
    _request_id,
    'closed',
    auth.uid(),
    public._actor_email(),
    coalesce(nullif(trim(_reason), ''), 'Issue closed by ' || coalesce(public._actor_email(), 'user')),
    jsonb_build_object('status', r.status),
    jsonb_build_object('status', 'cancelled')
  );
end;
$$;

grant execute on function public.close_maintenance_request(uuid, text) to authenticated;