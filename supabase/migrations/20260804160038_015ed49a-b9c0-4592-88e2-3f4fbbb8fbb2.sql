-- Helper: does the caller own the residence behind an accreditation application?
CREATE OR REPLACE FUNCTION public.owns_accreditation_application(_app_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.accreditation_applications a
    WHERE a.id = _app_id AND public.owns_accommodation(a.accommodation_id)
  )
$$;

-- Helper: may the caller (as institution staff / portfolio admin) see this application?
CREATE OR REPLACE FUNCTION public.staff_sees_accreditation_application(_app_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.accreditation_applications a
    WHERE a.id = _app_id
      AND (public.is_portfolio_admin() OR public.staff_sees_accommodation(a.accommodation_id))
  )
$$;

REVOKE ALL ON FUNCTION public.owns_accreditation_application(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_sees_accreditation_application(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_accreditation_application(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_sees_accreditation_application(uuid) TO authenticated, service_role;

-- ── room_asset_templates: scope reads to owned / overseen buildings ──
DROP POLICY IF EXISTS "Staff can read room asset templates" ON public.room_asset_templates;
CREATE POLICY "Scoped read of room asset templates"
ON public.room_asset_templates FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'super_admin'::app_role)
  OR accommodation_id IS NULL
  OR owns_accommodation(accommodation_id)
  OR staff_sees_accommodation(accommodation_id)
);

-- ── room_assets: owners write, staff read-only ──
DROP POLICY IF EXISTS "owner manages room assets" ON public.room_assets;
CREATE POLICY "owner manages room assets"
ON public.room_assets FOR ALL TO authenticated
USING (owns_room(room_id))
WITH CHECK (owns_room(room_id));

CREATE POLICY "staff read room assets"
ON public.room_assets FOR SELECT TO authenticated
USING (staff_sees_room(room_id));

-- ── accreditation_documents: staff reads scoped to their institution ──
DROP POLICY IF EXISTS "Staff read building accreditation documents" ON public.accreditation_documents;
CREATE POLICY "Scoped staff read of accreditation documents"
ON public.accreditation_documents FOR SELECT TO authenticated
USING (
  (accommodation_id IS NOT NULL AND (
     is_portfolio_admin() OR staff_sees_accommodation(accommodation_id)
   ))
  OR (application_id IS NOT NULL AND staff_sees_accreditation_application(application_id))
);

CREATE POLICY "Owner reads own application documents"
ON public.accreditation_documents FOR SELECT TO authenticated
USING (application_id IS NOT NULL AND owns_accreditation_application(application_id));

-- ── owner read access to their own accreditation workflow records ──
CREATE POLICY "owner reads own inspections"
ON public.accreditation_inspections FOR SELECT TO authenticated
USING (owns_accreditation_application(application_id));

CREATE POLICY "owner reads own checklist items"
ON public.accreditation_checklist_items FOR SELECT TO authenticated
USING (owns_accreditation_application(application_id));

CREATE POLICY "owner reads own remediations"
ON public.accreditation_remediations FOR SELECT TO authenticated
USING (owns_accreditation_application(application_id));

CREATE POLICY "owner reads own remediation items"
ON public.accreditation_remediation_items FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.accreditation_remediations r
  WHERE r.id = accreditation_remediation_items.remediation_id
    AND owns_accreditation_application(r.application_id)
));

-- ── institution links: public listing limited to accredited buildings ──
DROP POLICY IF EXISTS "acc_unis_read_all" ON public.accommodation_universities;
CREATE POLICY "acc_unis_public_read_accredited"
ON public.accommodation_universities FOR SELECT TO anon, authenticated
USING (EXISTS (
  SELECT 1 FROM public.accommodations acc
  WHERE acc.id = accommodation_universities.accommodation_id
    AND acc.accreditation_status = 'accredited'::accreditation_status
));

CREATE POLICY "acc_unis_operator_read"
ON public.accommodation_universities FOR SELECT TO authenticated
USING (is_portfolio_admin() OR staff_sees_accommodation(accommodation_id));