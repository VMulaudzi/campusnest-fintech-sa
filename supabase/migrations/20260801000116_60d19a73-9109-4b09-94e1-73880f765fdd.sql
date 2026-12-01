-- 1. Staff institution scoping -------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.staff_university_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.university_id FROM public.profiles p WHERE p.id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.staff_scope_university(_university_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'university_staff')
     AND _university_id IS NOT NULL
     AND _university_id = public.staff_university_id()
$$;

CREATE OR REPLACE FUNCTION public.staff_sees_campus(_campus_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.campuses c
    WHERE c.id = _campus_id AND public.staff_scope_university(c.university_id)
  )
$$;

CREATE OR REPLACE FUNCTION public.staff_sees_student(_student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.students s
    JOIN public.campuses c ON c.id = s.campus_id
    WHERE s.id = _student_id AND public.staff_scope_university(c.university_id)
  )
$$;

CREATE OR REPLACE FUNCTION public.staff_sees_accommodation(_accommodation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.accommodations a
    JOIN public.campuses c ON c.id = a.campus_id
    WHERE a.id = _accommodation_id AND public.staff_scope_university(c.university_id)
  )
$$;

CREATE OR REPLACE FUNCTION public.staff_sees_room(_room_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rooms r
    WHERE r.id = _room_id AND public.staff_sees_accommodation(r.accommodation_id)
  )
$$;

REVOKE ALL ON FUNCTION public.staff_university_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_scope_university(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_sees_campus(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_sees_student(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_sees_accommodation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_sees_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_university_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_scope_university(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_sees_campus(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_sees_student(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_sees_accommodation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_sees_room(uuid) TO authenticated;

-- Convenience: admin-level roles (unchanged scope)
CREATE OR REPLACE FUNCTION public.is_portfolio_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'super_admin')
      OR public.has_role(auth.uid(), 'campus_admin')
      OR public.has_role(auth.uid(), 'manager')
$$;
REVOKE ALL ON FUNCTION public.is_portfolio_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_portfolio_admin() TO authenticated;

-- students
DROP POLICY IF EXISTS "operators can read students" ON public.students;
CREATE POLICY "operators can read students" ON public.students FOR SELECT TO authenticated
USING (public.is_portfolio_admin() OR public.staff_sees_student(id));

-- applications
DROP POLICY IF EXISTS "operators can read applications" ON public.applications;
CREATE POLICY "operators can read applications" ON public.applications FOR SELECT TO authenticated
USING (public.is_portfolio_admin() OR public.staff_sees_student(student_id));

-- application_documents
DROP POLICY IF EXISTS "operators read application documents" ON public.application_documents;
CREATE POLICY "operators read application documents" ON public.application_documents FOR SELECT TO authenticated
USING (
  public.is_portfolio_admin()
  OR EXISTS (SELECT 1 FROM public.applications a WHERE a.id = application_documents.application_id AND public.staff_sees_student(a.student_id))
);

-- application_events
DROP POLICY IF EXISTS "Staff and owning students can view app events" ON public.application_events;
CREATE POLICY "Staff and owning students can view app events" ON public.application_events FOR SELECT TO authenticated
USING (
  public.is_portfolio_admin()
  OR EXISTS (
    SELECT 1 FROM public.applications a
    WHERE a.id = application_events.application_id
      AND (public.is_student_owner(a.student_id) OR public.staff_sees_student(a.student_id))
  )
);

-- allocations
DROP POLICY IF EXISTS "operators can read allocations" ON public.allocations;
CREATE POLICY "operators can read allocations" ON public.allocations FOR SELECT TO authenticated
USING (public.is_portfolio_admin() OR public.staff_sees_room(room_id) OR public.staff_sees_student(student_id));

-- rooms
DROP POLICY IF EXISTS "operators can read rooms" ON public.rooms;
CREATE POLICY "operators can read rooms" ON public.rooms FOR SELECT TO authenticated
USING (public.is_portfolio_admin() OR public.staff_sees_accommodation(accommodation_id));

-- accommodations (staff read)
DROP POLICY IF EXISTS "accommodation operators can read accommodations" ON public.accommodations;
CREATE POLICY "accommodation operators can read accommodations" ON public.accommodations FOR SELECT TO authenticated
USING (public.is_portfolio_admin() OR public.staff_sees_accommodation(id));

-- campuses
DROP POLICY IF EXISTS "campus operators manage campuses" ON public.campuses;
CREATE POLICY "campus operators manage campuses" ON public.campuses FOR ALL TO authenticated
USING (public.is_portfolio_admin() OR public.staff_scope_university(university_id))
WITH CHECK (public.is_portfolio_admin() OR public.staff_scope_university(university_id));

-- invoices
DROP POLICY IF EXISTS "invoices_staff_select" ON public.invoices;
CREATE POLICY "invoices_staff_select" ON public.invoices FOR SELECT TO authenticated
USING (
  public.is_portfolio_admin()
  OR public.has_role(auth.uid(), 'finance_officer')
  OR public.staff_sees_student(student_id)
);

DROP POLICY IF EXISTS "invoice_lines_select" ON public.invoice_lines;
CREATE POLICY "invoice_lines_select" ON public.invoice_lines FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.invoices i
  WHERE i.id = invoice_lines.invoice_id
    AND (
      public.is_student_owner(i.student_id)
      OR public.is_portfolio_admin()
      OR public.has_role(auth.uid(), 'finance_officer')
      OR public.staff_sees_student(i.student_id)
      OR (public.is_verified_provider() AND public.owns_accommodation(i.accommodation_id))
    )
));

-- maintenance requests
DROP POLICY IF EXISTS "maintenance operators view requests" ON public.maintenance_requests;
CREATE POLICY "maintenance operators view requests" ON public.maintenance_requests FOR SELECT TO authenticated
USING (
  public.is_portfolio_admin()
  OR public.has_role(auth.uid(), 'finance_officer')
  OR public.staff_sees_accommodation(accommodation_id)
);

DROP POLICY IF EXISTS "maintenance operators manage requests" ON public.maintenance_requests;
CREATE POLICY "maintenance operators manage requests" ON public.maintenance_requests FOR ALL TO authenticated
USING (public.is_portfolio_admin() OR public.staff_sees_accommodation(accommodation_id))
WITH CHECK (public.is_portfolio_admin() OR public.staff_sees_accommodation(accommodation_id));

DROP POLICY IF EXISTS "maintenance operators read audit history" ON public.maintenance_request_audit;
CREATE POLICY "maintenance operators read audit history" ON public.maintenance_request_audit FOR SELECT TO authenticated
USING (
  public.is_portfolio_admin()
  OR public.has_role(auth.uid(), 'finance_officer')
  OR EXISTS (
    SELECT 1 FROM public.maintenance_requests m
    WHERE m.id = maintenance_request_audit.request_id
      AND (
        public.staff_sees_accommodation(m.accommodation_id)
        OR (public.is_verified_provider() AND public.owns_accommodation(m.accommodation_id))
      )
  )
);

-- asset verifications
DROP POLICY IF EXISTS "asset operators manage verifications" ON public.asset_verifications;
CREATE POLICY "asset operators manage verifications" ON public.asset_verifications FOR ALL TO authenticated
USING (
  public.is_portfolio_admin()
  OR EXISTS (SELECT 1 FROM public.allocations a WHERE a.id = asset_verifications.allocation_id AND public.staff_sees_room(a.room_id))
)
WITH CHECK (
  public.is_portfolio_admin()
  OR EXISTS (SELECT 1 FROM public.allocations a WHERE a.id = asset_verifications.allocation_id AND public.staff_sees_room(a.room_id))
);

DROP POLICY IF EXISTS "asset operators manage verification items" ON public.asset_verification_items;
CREATE POLICY "asset operators manage verification items" ON public.asset_verification_items FOR ALL TO authenticated
USING (
  public.is_portfolio_admin()
  OR EXISTS (
    SELECT 1 FROM public.asset_verifications v
    JOIN public.allocations a ON a.id = v.allocation_id
    WHERE v.id = asset_verification_items.verification_id AND public.staff_sees_room(a.room_id)
  )
)
WITH CHECK (
  public.is_portfolio_admin()
  OR EXISTS (
    SELECT 1 FROM public.asset_verifications v
    JOIN public.allocations a ON a.id = v.allocation_id
    WHERE v.id = asset_verification_items.verification_id AND public.staff_sees_room(a.room_id)
  )
);

-- 2. Provider verification gating ------------------------------------------------
DROP POLICY IF EXISTS "provider reads own residence invoices" ON public.invoices;
CREATE POLICY "provider reads own residence invoices" ON public.invoices FOR SELECT TO authenticated
USING (public.is_verified_provider() AND public.owns_accommodation(accommodation_id));

DROP POLICY IF EXISTS "provider updates own residence invoices" ON public.invoices;
CREATE POLICY "provider updates own residence invoices" ON public.invoices FOR UPDATE TO authenticated
USING (public.is_verified_provider() AND public.owns_accommodation(accommodation_id))
WITH CHECK (public.is_verified_provider() AND public.owns_accommodation(accommodation_id));

DROP POLICY IF EXISTS "owner manages own maintenance" ON public.maintenance_requests;
CREATE POLICY "owner manages own maintenance" ON public.maintenance_requests FOR ALL TO authenticated
USING (public.is_verified_provider() AND public.owns_accommodation(accommodation_id))
WITH CHECK (public.is_verified_provider() AND public.owns_accommodation(accommodation_id));

DROP POLICY IF EXISTS "owner reads own maintenance" ON public.maintenance_requests;
CREATE POLICY "owner reads own maintenance" ON public.maintenance_requests FOR SELECT TO authenticated
USING (public.is_verified_provider() AND public.owns_accommodation(accommodation_id));

DROP POLICY IF EXISTS "provider manages own residence verifications" ON public.asset_verifications;
CREATE POLICY "provider manages own residence verifications" ON public.asset_verifications FOR ALL TO authenticated
USING (
  public.is_verified_provider()
  AND EXISTS (SELECT 1 FROM public.allocations a WHERE a.id = asset_verifications.allocation_id AND public.owns_room(a.room_id))
)
WITH CHECK (
  public.is_verified_provider()
  AND EXISTS (SELECT 1 FROM public.allocations a WHERE a.id = asset_verifications.allocation_id AND public.owns_room(a.room_id))
);

-- 3. Anonymous visitors: no contact PII on public residence listings ---------------
REVOKE SELECT ON public.accommodations FROM anon;
GRANT SELECT (
  id, name, address, description, photos, total_rooms, distance_from_campus_km,
  campus_id, accreditation_status, accreditation_expires_on,
  has_wifi, has_backup_power, has_study_areas, has_security_24_7,
  has_daily_meals, has_transport_service, has_zoning_cert,
  has_health_safety_cert, has_fire_safety_cert,
  created_at, updated_at
) ON public.accommodations TO anon;

-- 4. Student email fallback: only when the email uniquely identifies one record -----
CREATE OR REPLACE FUNCTION public.is_student_owner(_student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.students s
    WHERE s.id = _student_id AND s.user_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.students s
    JOIN auth.users u ON lower(u.email) = lower(s.email)
    WHERE s.id = _student_id
      AND s.user_id IS NULL
      AND s.email IS NOT NULL
      AND u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
      AND (SELECT count(*) FROM public.students s2 WHERE lower(s2.email) = lower(s.email)) = 1
      AND NOT EXISTS (SELECT 1 FROM public.students s3 WHERE s3.user_id = auth.uid())
  )
$$;

CREATE OR REPLACE FUNCTION public.current_student_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id FROM public.students s
  WHERE s.user_id = auth.uid()
     OR (
       s.user_id IS NULL
       AND s.email IS NOT NULL
       AND lower(s.email) = lower((
         SELECT u.email FROM auth.users u
         WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL
       ))
       AND (SELECT count(*) FROM public.students s2 WHERE lower(s2.email) = lower(s.email)) = 1
       AND NOT EXISTS (SELECT 1 FROM public.students s3 WHERE s3.user_id = auth.uid())
     )
  ORDER BY (s.user_id = auth.uid()) DESC NULLS LAST
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public._student_user_id(_student_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT s.user_id FROM public.students s WHERE s.id = _student_id),
    (SELECT u.id FROM public.students s
       JOIN auth.users u ON lower(u.email) = lower(s.email)
      WHERE s.id = _student_id AND s.user_id IS NULL AND s.email IS NOT NULL
        AND u.email_confirmed_at IS NOT NULL
        AND (SELECT count(*) FROM public.students s2 WHERE lower(s2.email) = lower(s.email)) = 1
        AND NOT EXISTS (SELECT 1 FROM public.students s3 WHERE s3.user_id = u.id)
      LIMIT 1)
  )
$$;

REVOKE ALL ON FUNCTION public._student_user_id(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_student_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_student_id() TO authenticated;