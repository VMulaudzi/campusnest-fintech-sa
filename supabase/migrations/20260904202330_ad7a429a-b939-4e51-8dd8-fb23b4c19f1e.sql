DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname='public' AND c.relkind='r'
  LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.role_table_grants g
                   WHERE g.table_schema='public' AND g.table_name=t.relname AND g.grantee='authenticated') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t.relname);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.role_table_grants g
                   WHERE g.table_schema='public' AND g.table_name=t.relname AND g.grantee='service_role') THEN
      EXECUTE format('GRANT ALL ON public.%I TO service_role', t.relname);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.role_table_grants g
                   WHERE g.table_schema='public' AND g.table_name=t.relname AND g.grantee='anon')
       AND EXISTS (SELECT 1 FROM pg_policy p
                   WHERE p.polrelid = format('public.%I', t.relname)::regclass
                     AND p.polcmd IN ('r','*')
                     AND 'anon' = ANY (SELECT rolname FROM pg_roles WHERE oid = ANY (p.polroles))) THEN
      EXECUTE format('GRANT SELECT ON public.%I TO anon', t.relname);
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE s record;
BEGIN
  FOR s IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname='public' AND c.relkind='S'
  LOOP
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.%I TO authenticated', s.relname);
    EXECUTE format('GRANT ALL ON SEQUENCE public.%I TO service_role', s.relname);
  END LOOP;
END $$;