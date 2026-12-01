REVOKE EXECUTE ON FUNCTION public.pay_escrow_balances(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pay_escrow_balances(uuid) TO service_role;