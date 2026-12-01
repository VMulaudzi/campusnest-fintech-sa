ALTER FUNCTION public.login_lockout_config() SET search_path = public;

REVOKE ALL ON FUNCTION public.tg_seed_support_visits() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.purge_login_attempts() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.login_lockout_config() FROM PUBLIC, anon, authenticated;