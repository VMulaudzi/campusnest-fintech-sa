
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS user_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS students_user_id_key ON public.students(user_id) WHERE user_id IS NOT NULL;

ALTER TABLE public.accommodations
  ADD COLUMN IF NOT EXISTS contact_email text,
  ADD COLUMN IF NOT EXISTS contact_phone text,
  ADD COLUMN IF NOT EXISTS owner_user_id uuid;
CREATE INDEX IF NOT EXISTS accommodations_owner_user_id_idx ON public.accommodations(owner_user_id);

CREATE OR REPLACE FUNCTION public.current_student_id()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT s.id FROM public.students s
  WHERE s.user_id = auth.uid()
     OR lower(s.email) = lower((SELECT u.email FROM auth.users u WHERE u.id = auth.uid()))
  ORDER BY (s.user_id = auth.uid()) DESC NULLS LAST
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.owns_accommodation(_accommodation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.accommodations a
    WHERE a.id = _accommodation_id AND a.owner_user_id = auth.uid()
  )
$$;
REVOKE ALL ON FUNCTION public.owns_accommodation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_accommodation(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "owner reads own accommodation" ON public.accommodations;
CREATE POLICY "owner reads own accommodation" ON public.accommodations
  FOR SELECT TO authenticated USING (owner_user_id = auth.uid());

DROP POLICY IF EXISTS "owner updates own accommodation" ON public.accommodations;
CREATE POLICY "owner updates own accommodation" ON public.accommodations
  FOR UPDATE TO authenticated
  USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid());

DROP POLICY IF EXISTS "owner manages own rooms" ON public.rooms;
CREATE POLICY "owner manages own rooms" ON public.rooms
  FOR ALL TO authenticated
  USING (public.owns_accommodation(accommodation_id))
  WITH CHECK (public.owns_accommodation(accommodation_id));

DROP POLICY IF EXISTS "owner manages own asset templates" ON public.room_asset_templates;
CREATE POLICY "owner manages own asset templates" ON public.room_asset_templates
  FOR ALL TO authenticated
  USING (public.owns_accommodation(accommodation_id))
  WITH CHECK (public.owns_accommodation(accommodation_id));

DROP POLICY IF EXISTS "owner reads own university links" ON public.accommodation_universities;
CREATE POLICY "owner reads own university links" ON public.accommodation_universities
  FOR SELECT TO authenticated USING (public.owns_accommodation(accommodation_id));

DROP POLICY IF EXISTS "owner reads own accreditation applications" ON public.accreditation_applications;
CREATE POLICY "owner reads own accreditation applications" ON public.accreditation_applications
  FOR SELECT TO authenticated USING (public.owns_accommodation(accommodation_id));

DROP POLICY IF EXISTS "owner reads own allocations" ON public.allocations;
CREATE POLICY "owner reads own allocations" ON public.allocations
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.rooms r
            WHERE r.id = allocations.room_id AND public.owns_accommodation(r.accommodation_id))
  );

DROP POLICY IF EXISTS "owner reads own maintenance" ON public.maintenance_requests;
CREATE POLICY "owner reads own maintenance" ON public.maintenance_requests
  FOR SELECT TO authenticated USING (public.owns_accommodation(accommodation_id));
