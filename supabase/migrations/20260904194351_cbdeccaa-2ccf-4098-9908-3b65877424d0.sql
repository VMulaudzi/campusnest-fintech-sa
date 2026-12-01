revoke execute on function public.revenue_overview() from anon, public;
revoke execute on function public.university_portal_metrics() from anon, public;
grant execute on function public.revenue_overview() to authenticated;
grant execute on function public.university_portal_metrics() to authenticated;