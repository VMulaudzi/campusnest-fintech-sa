
-- 1. Ownership binding: prefer verified user_id link; email fallback only for
-- legacy rows with no linked account, and only for confirmed emails.
CREATE OR REPLACE FUNCTION public.is_student_owner(_student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.students s
    WHERE s.id = _student_id AND s.user_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.students s
    JOIN auth.users u ON lower(u.email) = lower(s.email)
    WHERE s.id = _student_id
      AND s.user_id IS NULL
      AND u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
  )
$function$;

CREATE OR REPLACE FUNCTION public.current_student_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT s.id FROM public.students s
  WHERE s.user_id = auth.uid()
     OR (
       s.user_id IS NULL
       AND lower(s.email) = lower((
         SELECT u.email FROM auth.users u
         WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL
       ))
     )
  ORDER BY (s.user_id = auth.uid()) DESC NULLS LAST
  LIMIT 1
$function$;

CREATE OR REPLACE FUNCTION public._student_user_id(_student_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT COALESCE(
    (SELECT s.user_id FROM public.students s WHERE s.id = _student_id),
    (SELECT u.id FROM public.students s
       JOIN auth.users u ON lower(u.email) = lower(s.email)
      WHERE s.id = _student_id AND s.user_id IS NULL
        AND u.email_confirmed_at IS NOT NULL
      LIMIT 1)
  )
$function$;

-- Replace raw email-matching policies with the verified ownership check.
DROP POLICY IF EXISTS "students view own student record" ON public.students;
CREATE POLICY "students view own student record" ON public.students
FOR SELECT TO authenticated USING (public.is_student_owner(id));

DROP POLICY IF EXISTS "students view own bursaries" ON public.bursaries;
CREATE POLICY "students view own bursaries" ON public.bursaries
FOR SELECT TO authenticated USING (public.is_student_owner(student_id));

DROP POLICY IF EXISTS "students view own disbursements" ON public.disbursements;
CREATE POLICY "students view own disbursements" ON public.disbursements
FOR SELECT TO authenticated USING (public.is_student_owner(student_id));

DROP POLICY IF EXISTS "students create own disbursement requests" ON public.disbursement_requests;
CREATE POLICY "students create own disbursement requests" ON public.disbursement_requests
FOR INSERT TO authenticated WITH CHECK (public.is_student_owner(student_id));

DROP POLICY IF EXISTS "students view own disbursement requests" ON public.disbursement_requests;
CREATE POLICY "students view own disbursement requests" ON public.disbursement_requests
FOR SELECT TO authenticated USING (
  public.is_student_owner(student_id)
  OR public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'finance_officer')
  OR (public.has_role(auth.uid(), 'funder') AND public.funds_bursary(bursary_id))
);

-- 2. Verified + owner-scoped provider access.
CREATE OR REPLACE FUNCTION public.is_verified_provider()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT public.has_role(auth.uid(), 'accommodation_provider')
     AND public.partner_is_verified(auth.uid())
$function$;

GRANT EXECUTE ON FUNCTION public.is_verified_provider() TO authenticated;

DROP POLICY IF EXISTS "invoice_lines_select" ON public.invoice_lines;
CREATE POLICY "invoice_lines_select" ON public.invoice_lines
FOR SELECT TO authenticated USING (
  EXISTS (
    SELECT 1 FROM public.invoices i
    WHERE i.id = invoice_lines.invoice_id
      AND (
        public.is_student_owner(i.student_id)
        OR public.has_role(auth.uid(), 'super_admin')
        OR public.has_role(auth.uid(), 'campus_admin')
        OR public.has_role(auth.uid(), 'manager')
        OR public.has_role(auth.uid(), 'university_staff')
        OR public.has_role(auth.uid(), 'finance_officer')
        OR (public.is_verified_provider() AND public.owns_accommodation(i.accommodation_id))
      )
  )
);

DROP POLICY IF EXISTS "maintenance operators read audit history" ON public.maintenance_request_audit;
CREATE POLICY "maintenance operators read audit history" ON public.maintenance_request_audit
FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'campus_admin')
  OR public.has_role(auth.uid(), 'manager')
  OR public.has_role(auth.uid(), 'university_staff')
  OR public.has_role(auth.uid(), 'finance_officer')
  OR (
    public.is_verified_provider()
    AND EXISTS (
      SELECT 1 FROM public.maintenance_requests m
      WHERE m.id = maintenance_request_audit.request_id
        AND public.owns_accommodation(m.accommodation_id)
    )
  )
);

DROP POLICY IF EXISTS "asset operators manage verification items" ON public.asset_verification_items;
CREATE POLICY "asset operators manage verification items" ON public.asset_verification_items
FOR ALL TO authenticated USING (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'campus_admin')
  OR public.has_role(auth.uid(), 'manager')
  OR public.has_role(auth.uid(), 'university_staff')
) WITH CHECK (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'campus_admin')
  OR public.has_role(auth.uid(), 'manager')
  OR public.has_role(auth.uid(), 'university_staff')
);

DROP POLICY IF EXISTS "provider manages own residence verification items" ON public.asset_verification_items;
CREATE POLICY "provider manages own residence verification items" ON public.asset_verification_items
FOR ALL TO authenticated USING (
  public.is_verified_provider() AND EXISTS (
    SELECT 1 FROM public.asset_verifications v
    JOIN public.allocations a ON a.id = v.allocation_id
    WHERE v.id = asset_verification_items.verification_id AND public.owns_room(a.room_id)
  )
) WITH CHECK (
  public.is_verified_provider() AND EXISTS (
    SELECT 1 FROM public.asset_verifications v
    JOIN public.allocations a ON a.id = v.allocation_id
    WHERE v.id = asset_verification_items.verification_id AND public.owns_room(a.room_id)
  )
);

DROP POLICY IF EXISTS "acc_unis_manage" ON public.accommodation_universities;
CREATE POLICY "acc_unis_manage" ON public.accommodation_universities
FOR ALL TO authenticated USING (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'manager')
  OR (public.is_verified_provider() AND public.owns_accommodation(accommodation_id))
) WITH CHECK (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'manager')
  OR (public.is_verified_provider() AND public.owns_accommodation(accommodation_id))
);

-- 3. Public signup may no longer self-grant university_staff.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  _requested text := lower(coalesce(NEW.raw_user_meta_data->>'role_requested',''));
  _role public.app_role;
  _inv record;
  _r public.app_role;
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

  -- Self-service signup may only ever pick a non-privileged persona.
  -- university_staff, manager, campus_admin, finance_officer, super_admin and
  -- employer are recorded as requests and must be granted by a super admin.
  _role := CASE _requested
    WHEN 'student' THEN 'student'::public.app_role
    WHEN 'graduate' THEN 'student'::public.app_role
    WHEN 'funder' THEN 'funder'::public.app_role
    WHEN 'provider' THEN 'accommodation_provider'::public.app_role
    WHEN 'accommodation_provider' THEN 'accommodation_provider'::public.app_role
    ELSE NULL
  END;

  IF _role IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, _role)
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  SELECT * INTO _inv FROM public.admin_invitations
   WHERE lower(email) = lower(COALESCE(NEW.email, ''))
     AND status = 'pending'
     AND expires_at > now()
     AND array_length(roles, 1) >= 1
   ORDER BY created_at DESC LIMIT 1;

  IF _inv.id IS NOT NULL THEN
    DELETE FROM public.user_roles ur
     WHERE ur.user_id = NEW.id
       AND ur.role <> ALL (_inv.roles)
       AND ur.role <> 'student'::public.app_role;

    FOREACH _r IN ARRAY _inv.roles LOOP
      INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, _r)
      ON CONFLICT (user_id, role) DO NOTHING;
    END LOOP;

    UPDATE public.admin_invitations
       SET status = 'accepted', accepted_at = now(), accepted_by = NEW.id
     WHERE id = _inv.id;

    UPDATE public.admin_invitations
       SET status = 'revoked', revoked_at = now()
     WHERE lower(email) = lower(COALESCE(NEW.email, ''))
       AND status = 'pending'
       AND id <> _inv.id;
  END IF;

  RETURN NEW;
END;
$function$;

-- 4. Search request attribution can only be NULL (anon) or the caller (authenticated).
DROP POLICY IF EXISTS "acc_search_insert_any" ON public.accommodation_search_requests;
