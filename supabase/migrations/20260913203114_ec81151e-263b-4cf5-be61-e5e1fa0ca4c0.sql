insert into public.user_roles (user_id, role)
select '455b8a99-8eb0-4890-9a13-3e70be421217'::uuid, r
from unnest(array['super_admin','manager','campus_admin','finance_officer','university_staff','payment_approver','university_approver','grow_link_admin']::app_role[]) as r
on conflict (user_id, role) do nothing;