-- 1) Wallet PIN material must never be readable by funders.
DROP POLICY IF EXISTS "Students read own wallet" ON public.pay_wallets;
CREATE POLICY "Students read own wallet"
ON public.pay_wallets
FOR SELECT
TO authenticated
USING (
  student_id = public.current_student_id()
  OR public.is_pay_operator()
);

-- 2) Internal-only SECURITY DEFINER helpers: not callable from the Data API.
REVOKE EXECUTE ON FUNCTION public.escrow_release_allowed(uuid, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_active_building_subscription(uuid, text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pay_wallet_balance(uuid, text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.platform_usage_overview(date, date) FROM anon, authenticated;

-- 3) Trigger functions are fired by the database only; no client role needs EXECUTE.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prorettype = 'trigger'::regtype
      AND (has_function_privilege('anon', p.oid, 'EXECUTE')
        OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
  END LOOP;
END $$;