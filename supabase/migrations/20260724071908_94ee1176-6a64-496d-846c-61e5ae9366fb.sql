
-- Replace maintenance SELECT policies that query auth.users directly
-- (which fails for the `authenticated` role with "permission denied for table users").
-- Use the existing SECURITY DEFINER helper public._actor_email() instead.

DROP POLICY IF EXISTS "own reported maintenance visible to reporter" ON public.maintenance_requests;
CREATE POLICY "own reported maintenance visible to reporter"
ON public.maintenance_requests FOR SELECT
TO authenticated
USING (
  reporter_contact IS NOT NULL
  AND lower(reporter_contact) = lower(public._actor_email())
);

DROP POLICY IF EXISTS "reps and staff view own reported maintenance" ON public.maintenance_requests;
