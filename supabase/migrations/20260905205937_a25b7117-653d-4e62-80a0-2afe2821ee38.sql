REVOKE EXECUTE ON FUNCTION public.facility_fee_rate() FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.tg_payment_request_platform_fee() FROM anon, authenticated, public;
GRANT EXECUTE ON FUNCTION public.facility_fee_rate() TO service_role;