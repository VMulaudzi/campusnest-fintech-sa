create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  paddle_subscription_id text not null unique,
  paddle_customer_id text not null,
  product_id text not null,
  price_id text not null,
  quantity integer not null default 1,
  status text not null default 'active',
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean default false,
  environment text not null default 'sandbox',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_subscriptions_user_id on public.subscriptions(user_id);
create index if not exists idx_subscriptions_paddle_id on public.subscriptions(paddle_subscription_id);

grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;
alter table public.subscriptions enable row level security;

create policy "Users view own subscriptions"
  on public.subscriptions for select to authenticated
  using (auth.uid() = user_id or public.is_portfolio_admin());

create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

create table if not exists public.placement_charges (
  id uuid primary key default gen_random_uuid(),
  provider_user_id uuid not null references auth.users(id) on delete cascade,
  allocation_id uuid not null references public.allocations(id) on delete cascade,
  accommodation_id uuid references public.accommodations(id) on delete set null,
  batch_id uuid,
  amount_cents integer not null default 10000,
  currency text not null default 'ZAR',
  status text not null default 'pending',
  paddle_transaction_id text,
  environment text not null default 'sandbox',
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (allocation_id)
);

create index if not exists idx_placement_charges_provider on public.placement_charges(provider_user_id);
create index if not exists idx_placement_charges_batch on public.placement_charges(batch_id);

grant select on public.placement_charges to authenticated;
grant all on public.placement_charges to service_role;
alter table public.placement_charges enable row level security;

create policy "Providers view own placement charges"
  on public.placement_charges for select to authenticated
  using (auth.uid() = provider_user_id or public.is_portfolio_admin());

create trigger placement_charges_set_updated_at
  before update on public.placement_charges
  for each row execute function public.set_updated_at();

create or replace function public.has_active_building_subscription(
  user_uuid uuid,
  check_env text default 'live'
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.subscriptions
    where user_id = user_uuid
      and environment = check_env
      and price_id = 'building_monthly'
      and status in ('active', 'trialing', 'past_due')
      and (current_period_end is null or current_period_end > now())
  );
$$;

revoke all on function public.has_active_building_subscription(uuid, text) from public, anon;
grant execute on function public.has_active_building_subscription(uuid, text) to authenticated, service_role;