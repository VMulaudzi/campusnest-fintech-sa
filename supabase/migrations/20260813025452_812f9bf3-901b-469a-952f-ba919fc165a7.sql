REVOKE EXECUTE ON FUNCTION public.pricing_amount(text) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.reseller_rate(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.pricing_amount(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reseller_rate(text) TO authenticated, service_role;