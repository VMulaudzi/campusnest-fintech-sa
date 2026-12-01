DO $$
DECLARE t record; ok boolean;
BEGIN
  FOR t IN SELECT c.relname AS n FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname='public' AND c.relkind='r'
  LOOP
    SELECT EXISTS (SELECT 1 FROM information_schema.role_table_grants WHERE grantee='authenticated' AND table_schema='public' AND table_name=t.n AND privilege_type IN ('SELECT','INSERT','UPDATE','DELETE')) INTO ok;
    IF NOT ok THEN EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t.n); END IF;

    SELECT EXISTS (SELECT 1 FROM information_schema.role_table_grants WHERE grantee='service_role' AND table_schema='public' AND table_name=t.n AND privilege_type IN ('SELECT','INSERT','UPDATE','DELETE')) INTO ok;
    IF NOT ok THEN EXECUTE format('GRANT ALL ON public.%I TO service_role', t.n); END IF;

    SELECT EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname='public' AND p.tablename=t.n
        AND p.cmd IN ('SELECT','ALL')
        AND (p.roles @> ARRAY['anon']::name[] OR p.roles @> ARRAY['public']::name[])
    ) INTO ok;
    IF ok THEN EXECUTE format('GRANT SELECT ON public.%I TO anon', t.n); END IF;
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;