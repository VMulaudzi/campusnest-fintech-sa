insert into public.user_roles (user_id, role)
select u.id, roles.role
from auth.users as u
cross join unnest(array['super_admin','manager','campus_admin','finance_officer','university_staff','payment_approver','university_approver','grow_link_admin']::app_role[]) as roles(role)
where u.id = '455b8a99-8eb0-4890-9a13-3e70be421217'::uuid
on conflict (user_id, role) do nothing;