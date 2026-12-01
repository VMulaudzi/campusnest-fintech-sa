-- 1. Strip visitor (anon) privileges from every table with no anon policy.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND NOT EXISTS (
        SELECT 1 FROM pg_policies p
        WHERE p.schemaname = 'public' AND p.tablename = c.relname AND 'anon' = ANY (p.roles)
      )
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', r.relname);
  END LOOP;
END $$;

-- 2. Audit / system-owned tables are read-only for app users.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT unnest(ARRAY[
      'admin_invitation_audit','allocation_events','analytics_report_deliveries',
      'analytics_report_runs','bulk_account_runs','login_attempts',
      'maintenance_request_audit','message_events','nexus_audit_log',
      'placement_charges','subscriptions'
    ]) AS relname
  LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM anon, authenticated', r.relname);
  END LOOP;
END $$;

-- 3. Profile updates cannot be re-pointed at another account.
DROP POLICY IF EXISTS "own profile write" ON public.profiles;
CREATE POLICY "own profile write" ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 4. Employers only see applicant profiles for live applications.
DROP POLICY IF EXISTS "employers read applicant profiles" ON public.student_profiles;
CREATE POLICY "employers read applicant profiles" ON public.student_profiles
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.opportunity_applications a
    JOIN public.opportunities o ON o.id = a.opportunity_id
    WHERE a.user_id = student_profiles.user_id
      AND o.posted_by = auth.uid()
      AND a.status <> 'withdrawn'::opportunity_app_status
  ));

-- 5. Remove duplicate student self-read policy.
DROP POLICY IF EXISTS "students view own student record" ON public.students;
