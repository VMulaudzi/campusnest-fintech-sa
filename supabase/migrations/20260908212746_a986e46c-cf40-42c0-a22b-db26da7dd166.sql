
REVOKE EXECUTE ON FUNCTION public.can_manage_allowance_rules(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_view_allowance_rules(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.guard_locked_allowance_rule() FROM PUBLIC, anon, authenticated;
