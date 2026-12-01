CREATE OR REPLACE FUNCTION public.whatsapp_balance(_user uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT COALESCE((SELECT balance FROM public.whatsapp_credit_wallets WHERE owner_user_id = _user), 0);
$$;
REVOKE EXECUTE ON FUNCTION public.whatsapp_balance(uuid) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.whatsapp_balance(uuid) TO authenticated, service_role;