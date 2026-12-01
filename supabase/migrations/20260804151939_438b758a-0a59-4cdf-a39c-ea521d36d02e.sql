-- 1. Escrow lookup: enforce authorization inside the SECURITY DEFINER function
CREATE OR REPLACE FUNCTION public.resolve_escrow_account(_accommodation_id uuid, _funder_id uuid)
RETURNS TABLE (id uuid, name text, status text, agent_user_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.id, e.name, e.status, e.agent_user_id
  FROM public.pay_escrow_accounts e
  WHERE (
      public.is_pay_operator()
      OR e.agent_user_id = auth.uid()
      OR e.created_by = auth.uid()
      OR (e.accommodation_id IS NOT NULL AND public.owns_accommodation(e.accommodation_id))
      OR (e.funder_id IS NOT NULL AND public.owns_funder(e.funder_id))
    )
    AND (
      (e.accommodation_id IS NOT NULL AND e.accommodation_id = _accommodation_id)
      OR (e.accommodation_id IS NULL AND e.funder_id IS NOT NULL AND e.funder_id = _funder_id)
      OR (e.accommodation_id IS NULL AND e.funder_id IS NULL)
    )
  ORDER BY
    CASE WHEN e.accommodation_id = _accommodation_id THEN 0
         WHEN e.funder_id = _funder_id THEN 1
         ELSE 2 END,
    CASE WHEN e.status = 'approved' THEN 0 ELSE 1 END,
    e.created_at DESC
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.resolve_escrow_account(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_escrow_account(uuid, uuid) TO authenticated, service_role;

-- escrow_release_allowed must still work as an internal gate regardless of caller,
-- so it reads the table directly (definer) and stays revoked from client roles.
CREATE OR REPLACE FUNCTION public.escrow_release_allowed(_accommodation_id uuid, _funder_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT e.status = 'approved'
    FROM public.pay_escrow_accounts e
    WHERE (e.accommodation_id IS NOT NULL AND e.accommodation_id = _accommodation_id)
       OR (e.accommodation_id IS NULL AND e.funder_id IS NOT NULL AND e.funder_id = _funder_id)
       OR (e.accommodation_id IS NULL AND e.funder_id IS NULL)
    ORDER BY
      CASE WHEN e.accommodation_id = _accommodation_id THEN 0
           WHEN e.funder_id = _funder_id THEN 1
           ELSE 2 END,
      CASE WHEN e.status = 'approved' THEN 0 ELSE 1 END,
      e.created_at DESC
    LIMIT 1
  ), false)
$$;

REVOKE ALL ON FUNCTION public.escrow_release_allowed(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.escrow_release_allowed(uuid, uuid) TO service_role;

-- 2. room_assets: scoped owner / staff / student policies
DROP POLICY IF EXISTS "owner manages room assets" ON public.room_assets;
CREATE POLICY "owner manages room assets" ON public.room_assets FOR ALL TO authenticated
USING (public.owns_room(room_id) OR public.staff_sees_room(room_id))
WITH CHECK (public.owns_room(room_id) OR public.staff_sees_room(room_id));

DROP POLICY IF EXISTS "student reads own room assets" ON public.room_assets;
CREATE POLICY "student reads own room assets" ON public.room_assets FOR SELECT TO authenticated
USING (public.student_allocated_to_room(room_id));

-- 3. universities: hide submitted_by from anonymous visitors
REVOKE SELECT ON public.universities FROM anon;
GRANT SELECT (id, name, short_code, province, institution_type, website, verified, created_at, updated_at)
  ON public.universities TO anon;