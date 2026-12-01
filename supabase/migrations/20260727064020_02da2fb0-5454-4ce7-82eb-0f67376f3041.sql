DO $$
DECLARE
  tbl record;
BEGIN
  FOR tbl IN
    SELECT c.relname AS table_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r'
      AND n.nspname = 'public'
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tbl.table_name);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', tbl.table_name);
  END LOOP;
END;
$$;

-- Public read grants for intentionally public/non-sensitive tables and intake forms.
GRANT SELECT ON public.universities TO anon;
GRANT INSERT ON public.contact_requests TO anon;

ALTER TABLE public.campuses
  ADD COLUMN IF NOT EXISTS address text;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _requested text := lower(coalesce(NEW.raw_user_meta_data->>'role_requested',''));
  _role public.app_role;
BEGIN
  INSERT INTO public.profiles (id, full_name, email, organization_name, role_requested)
  VALUES (
    NEW.id,
    NULLIF(NEW.raw_user_meta_data->>'full_name', ''),
    NEW.email,
    NULLIF(NEW.raw_user_meta_data->>'organization_name', ''),
    NULLIF(_requested, '')
  )
  ON CONFLICT (id) DO UPDATE
    SET full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        email = COALESCE(EXCLUDED.email, public.profiles.email),
        organization_name = COALESCE(EXCLUDED.organization_name, public.profiles.organization_name),
        role_requested = COALESCE(EXCLUDED.role_requested, public.profiles.role_requested);

  _role := CASE _requested
    WHEN 'student' THEN 'student'::public.app_role
    WHEN 'funder' THEN 'funder'::public.app_role
    WHEN 'university' THEN 'university_staff'::public.app_role
    WHEN 'university_staff' THEN 'university_staff'::public.app_role
    WHEN 'provider' THEN 'accommodation_provider'::public.app_role
    WHEN 'accommodation_provider' THEN 'accommodation_provider'::public.app_role
    ELSE NULL
  END;

  IF _role IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, _role)
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;

DROP POLICY IF EXISTS "admin campuses" ON public.campuses;
CREATE POLICY "campus operators manage campuses"
ON public.campuses
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
);

DROP POLICY IF EXISTS "admin maintenance" ON public.maintenance_requests;
DROP POLICY IF EXISTS "admin staff write maintenance" ON public.maintenance_requests;
CREATE POLICY "maintenance operators manage requests"
ON public.maintenance_requests
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
  OR public.has_role(auth.uid(), 'accommodation_provider'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
  OR public.has_role(auth.uid(), 'accommodation_provider'::public.app_role)
);

DROP POLICY IF EXISTS "admin staff view maintenance" ON public.maintenance_requests;
CREATE POLICY "maintenance operators view requests"
ON public.maintenance_requests
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
  OR public.has_role(auth.uid(), 'finance_officer'::public.app_role)
  OR public.has_role(auth.uid(), 'accommodation_provider'::public.app_role)
);

DROP POLICY IF EXISTS "admin verifications" ON public.asset_verifications;
CREATE POLICY "asset operators manage verifications"
ON public.asset_verifications
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
  OR public.has_role(auth.uid(), 'accommodation_provider'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
  OR public.has_role(auth.uid(), 'accommodation_provider'::public.app_role)
);

DROP POLICY IF EXISTS "admin verification items" ON public.asset_verification_items;
CREATE POLICY "asset operators manage verification items"
ON public.asset_verification_items
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
  OR public.has_role(auth.uid(), 'accommodation_provider'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
  OR public.has_role(auth.uid(), 'accommodation_provider'::public.app_role)
);

DROP POLICY IF EXISTS "maintenance staff read audit history" ON public.maintenance_request_audit;
CREATE POLICY "maintenance operators read audit history"
ON public.maintenance_request_audit
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
  OR public.has_role(auth.uid(), 'finance_officer'::public.app_role)
  OR public.has_role(auth.uid(), 'accommodation_provider'::public.app_role)
);