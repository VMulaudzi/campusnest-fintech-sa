
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _requested text := lower(coalesce(NEW.raw_user_meta_data->>'role_requested',''));
  _role public.app_role;
BEGIN
  INSERT INTO public.profiles (id, full_name, email, organization_name, role_requested)
  VALUES (
    NEW.id,
    NEW.raw_user_meta_data->>'full_name',
    NEW.email,
    NEW.raw_user_meta_data->>'organization_name',
    _requested
  )
  ON CONFLICT (id) DO UPDATE
    SET full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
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
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

DROP POLICY IF EXISTS "admin staff view maintenance" ON public.maintenance_requests;
CREATE POLICY "admin staff view maintenance"
  ON public.maintenance_requests FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(),'super_admin')
    OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'university_staff')
    OR public.has_role(auth.uid(),'manager')
  );

DROP POLICY IF EXISTS "admin staff write maintenance" ON public.maintenance_requests;
CREATE POLICY "admin staff write maintenance"
  ON public.maintenance_requests FOR ALL
  TO authenticated
  USING (
    public.has_role(auth.uid(),'super_admin')
    OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'manager')
  )
  WITH CHECK (
    public.has_role(auth.uid(),'super_admin')
    OR public.has_role(auth.uid(),'campus_admin')
    OR public.has_role(auth.uid(),'manager')
  );
