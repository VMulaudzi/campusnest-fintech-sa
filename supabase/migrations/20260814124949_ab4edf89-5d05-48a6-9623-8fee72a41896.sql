REVOKE ALL ON FUNCTION public.tg_payment_request_approval_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tg_payment_request_approval_guard() TO service_role;