create or replace function public.has_active_building_subscription(user_uuid uuid, check_env text default 'live'::text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select exists (
    select 1 from public.subscriptions
    where user_id = user_uuid
      and environment = check_env
      and price_id = 'building_monthly'
      and (
        (status in ('active','trialing','past_due')
          and (current_period_end is null or current_period_end + interval '7 days' > now()))
        or (status = 'canceled' and current_period_end is not null and current_period_end > now())
      )
  );
$function$;

revoke all on function public.has_active_building_subscription(uuid, text) from public, anon;
grant execute on function public.has_active_building_subscription(uuid, text) to authenticated, service_role;