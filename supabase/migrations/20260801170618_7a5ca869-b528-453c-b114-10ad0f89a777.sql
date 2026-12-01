-- 1. Access level for provider team members ---------------------------------
CREATE TYPE public.provider_access_level AS ENUM ('view', 'operations', 'full');

CREATE TABLE public.provider_team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  member_user_id uuid,
  email text NOT NULL,
  full_name text,
  access_level public.provider_access_level NOT NULL DEFAULT 'operations',
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','revoked')),
  invited_by uuid,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX provider_team_members_owner_email_key
  ON public.provider_team_members (owner_user_id, lower(email))
  WHERE status <> 'revoked';
CREATE INDEX provider_team_members_member_idx ON public.provider_team_members (member_user_id, status);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_team_members TO authenticated;
GRANT ALL ON public.provider_team_members TO service_role;
ALTER TABLE public.provider_team_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner manages own provider team"
  ON public.provider_team_members FOR ALL TO authenticated
  USING (owner_user_id = auth.uid() OR public.is_portfolio_admin())
  WITH CHECK (owner_user_id = auth.uid() OR public.is_portfolio_admin());

CREATE POLICY "member reads own membership"
  ON public.provider_team_members FOR SELECT TO authenticated
  USING (member_user_id = auth.uid());

CREATE TRIGGER provider_team_members_updated_at
  BEFORE UPDATE ON public.provider_team_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Admin-granted read access for universities / funders --------------------
CREATE TABLE public.data_access_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grantee_user_id uuid NOT NULL,
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  note text,
  active boolean NOT NULL DEFAULT true,
  granted_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX data_access_grants_unique ON public.data_access_grants (grantee_user_id, accommodation_id);
CREATE INDEX data_access_grants_grantee_idx ON public.data_access_grants (grantee_user_id, active);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.data_access_grants TO authenticated;
GRANT ALL ON public.data_access_grants TO service_role;
ALTER TABLE public.data_access_grants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admins manage data grants"
  ON public.data_access_grants FOR ALL TO authenticated
  USING (public.is_portfolio_admin())
  WITH CHECK (public.is_portfolio_admin());

CREATE POLICY "grantee reads own grants"
  ON public.data_access_grants FOR SELECT TO authenticated
  USING (grantee_user_id = auth.uid());

CREATE TRIGGER data_access_grants_updated_at
  BEFORE UPDATE ON public.data_access_grants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Helper functions --------------------------------------------------------
-- Operational parity: the owner plus operations/full team members.
CREATE OR REPLACE FUNCTION public.owns_accommodation(_accommodation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.accommodations a
    WHERE a.id = _accommodation_id
      AND (
        a.owner_user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.provider_team_members m
          WHERE m.owner_user_id = a.owner_user_id
            AND m.member_user_id = auth.uid()
            AND m.status = 'active'
            AND m.access_level IN ('operations','full')
        )
      )
  )
$$;

-- Finance areas: the owner plus full-access team members only.
CREATE OR REPLACE FUNCTION public.provider_finance_accommodation(_accommodation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.accommodations a
    WHERE a.id = _accommodation_id
      AND (
        a.owner_user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.provider_team_members m
          WHERE m.owner_user_id = a.owner_user_id
            AND m.member_user_id = auth.uid()
            AND m.status = 'active'
            AND m.access_level = 'full'
        )
      )
  )
$$;

-- Read-only reach: operational access, view-only team members, admin grants.
CREATE OR REPLACE FUNCTION public.can_view_building(_accommodation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _accommodation_id IS NOT NULL AND (
    public.owns_accommodation(_accommodation_id)
    OR EXISTS (
      SELECT 1 FROM public.accommodations a
      JOIN public.provider_team_members m ON m.owner_user_id = a.owner_user_id
      WHERE a.id = _accommodation_id
        AND m.member_user_id = auth.uid()
        AND m.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.data_access_grants g
      WHERE g.accommodation_id = _accommodation_id
        AND g.grantee_user_id = auth.uid()
        AND g.active
    )
  )
$$;

CREATE OR REPLACE FUNCTION public.can_view_building_student(_student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.allocations al
    JOIN public.rooms r ON r.id = al.room_id
    WHERE al.student_id = _student_id AND public.can_view_building(r.accommodation_id)
  ) OR EXISTS (
    SELECT 1 FROM public.applications a
    WHERE a.student_id = _student_id
      AND public.can_view_building(COALESCE(a.accommodation_id, a.preferred_accommodation_id))
  )
$$;

-- Team members inherit the main provider's approval status.
CREATE OR REPLACE FUNCTION public.partner_is_verified(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.has_role(_user_id, 'super_admin')
    OR EXISTS (
      SELECT 1 FROM public.provider_team_members m
      JOIN public.partner_verifications pv ON pv.user_id = m.owner_user_id
      WHERE m.member_user_id = _user_id
        AND m.status = 'active'
        AND pv.partner_kind = 'accommodation_provider'
        AND pv.status = 'approved'
    )
    OR NOT EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = _user_id
        AND ur.role IN ('accommodation_provider','funder')
        AND NOT EXISTS (
          SELECT 1 FROM public.partner_verifications pv
          WHERE pv.user_id = _user_id
            AND pv.partner_kind = (CASE WHEN ur.role = 'funder' THEN 'funder' ELSE 'accommodation_provider' END)::public.partner_kind
            AND pv.status = 'approved'
        )
    );
$$;

REVOKE EXECUTE ON FUNCTION public.provider_finance_accommodation(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.can_view_building(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.can_view_building_student(uuid) FROM anon;

-- 4. Finance policies move from operational ownership to finance access ------
DROP POLICY "budgets owner manage" ON public.building_budgets;
CREATE POLICY "budgets owner manage" ON public.building_budgets FOR ALL TO authenticated
  USING (public.provider_finance_accommodation(accommodation_id))
  WITH CHECK (public.provider_finance_accommodation(accommodation_id));

DROP POLICY "finance entries owner manage" ON public.building_finance_entries;
CREATE POLICY "finance entries owner manage" ON public.building_finance_entries FOR ALL TO authenticated
  USING (public.provider_finance_accommodation(accommodation_id))
  WITH CHECK (public.provider_finance_accommodation(accommodation_id));

DROP POLICY "invoice_lines_select" ON public.invoice_lines;
CREATE POLICY "invoice_lines_select" ON public.invoice_lines FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.invoices i
    WHERE i.id = invoice_lines.invoice_id
      AND (
        public.is_student_owner(i.student_id)
        OR public.is_portfolio_admin()
        OR public.has_role(auth.uid(), 'finance_officer'::app_role)
        OR public.staff_sees_student(i.student_id)
        OR (public.is_verified_provider() AND public.provider_finance_accommodation(i.accommodation_id))
        OR public.can_view_building(i.accommodation_id)
      )
  ));

DROP POLICY "provider manages own residence invoices" ON public.invoices;
CREATE POLICY "provider manages own residence invoices" ON public.invoices FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'accommodation_provider'::app_role)
              AND public.provider_finance_accommodation(accommodation_id));

DROP POLICY "provider reads own residence invoices" ON public.invoices;
CREATE POLICY "provider reads own residence invoices" ON public.invoices FOR SELECT TO authenticated
  USING ((public.is_verified_provider() AND public.provider_finance_accommodation(accommodation_id))
         OR public.can_view_building(accommodation_id));

DROP POLICY "provider updates own residence invoices" ON public.invoices;
CREATE POLICY "provider updates own residence invoices" ON public.invoices FOR UPDATE TO authenticated
  USING (public.is_verified_provider() AND public.provider_finance_accommodation(accommodation_id))
  WITH CHECK (public.is_verified_provider() AND public.provider_finance_accommodation(accommodation_id));

DROP POLICY "cost items manageable by operators and residence owners" ON public.maintenance_cost_items;
CREATE POLICY "cost items manageable by operators and residence owners" ON public.maintenance_cost_items FOR ALL TO authenticated
  USING (public.is_maintenance_operator(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.maintenance_requests m
    WHERE m.id = maintenance_cost_items.request_id AND public.provider_finance_accommodation(m.accommodation_id)))
  WITH CHECK (public.is_maintenance_operator(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.maintenance_requests m
    WHERE m.id = maintenance_cost_items.request_id AND public.provider_finance_accommodation(m.accommodation_id)));

DROP POLICY "provider invoices manageable by operators and residence owners" ON public.provider_invoices;
CREATE POLICY "provider invoices manageable by operators and residence owners" ON public.provider_invoices FOR ALL TO authenticated
  USING (public.is_maintenance_operator(auth.uid()) OR public.provider_finance_accommodation(accommodation_id))
  WITH CHECK (public.is_maintenance_operator(auth.uid()) OR public.provider_finance_accommodation(accommodation_id));

DROP POLICY "provider invoice lines follow their invoice" ON public.provider_invoice_lines;
CREATE POLICY "provider invoice lines follow their invoice" ON public.provider_invoice_lines FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.provider_invoices i
    WHERE i.id = provider_invoice_lines.invoice_id
      AND (public.is_maintenance_operator(auth.uid()) OR public.provider_finance_accommodation(i.accommodation_id))))
  WITH CHECK (EXISTS (SELECT 1 FROM public.provider_invoices i
    WHERE i.id = provider_invoice_lines.invoice_id
      AND (public.is_maintenance_operator(auth.uid()) OR public.provider_finance_accommodation(i.accommodation_id))));

DROP POLICY "recon flags provider read" ON public.reconciliation_flags;
CREATE POLICY "recon flags provider read" ON public.reconciliation_flags FOR SELECT TO authenticated
  USING (accommodation_id IS NOT NULL AND public.provider_finance_accommodation(accommodation_id));

DROP POLICY "recon flags provider update" ON public.reconciliation_flags;
CREATE POLICY "recon flags provider update" ON public.reconciliation_flags FOR UPDATE TO authenticated
  USING (accommodation_id IS NOT NULL AND public.provider_finance_accommodation(accommodation_id))
  WITH CHECK (accommodation_id IS NOT NULL AND public.provider_finance_accommodation(accommodation_id));

-- 5. Read-only reach for view-only team members and granted institutions -----
CREATE POLICY "granted read of buildings" ON public.accommodations FOR SELECT TO authenticated
  USING (public.can_view_building(id));

CREATE POLICY "granted read of rooms" ON public.rooms FOR SELECT TO authenticated
  USING (public.can_view_building(accommodation_id));

CREATE POLICY "granted read of allocations" ON public.allocations FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.rooms r WHERE r.id = allocations.room_id AND public.can_view_building(r.accommodation_id)));

CREATE POLICY "granted read of applications" ON public.applications FOR SELECT TO authenticated
  USING (public.can_view_building(COALESCE(accommodation_id, preferred_accommodation_id)));

CREATE POLICY "granted read of students" ON public.students FOR SELECT TO authenticated
  USING (public.can_view_building_student(id));

CREATE POLICY "granted read of maintenance" ON public.maintenance_requests FOR SELECT TO authenticated
  USING (public.can_view_building(accommodation_id));

CREATE POLICY "granted read of resident messages" ON public.resident_messages FOR SELECT TO authenticated
  USING (public.can_view_building(accommodation_id));