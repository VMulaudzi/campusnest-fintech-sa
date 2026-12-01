CREATE OR REPLACE FUNCTION public.staff_scope_university(_university_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    public.has_role(auth.uid(), 'university_staff'::public.app_role)
    OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'university_approver'::public.app_role)
  )
  AND _university_id = public.staff_university_id();
$$;

DROP POLICY IF EXISTS "Admins and finance manage bursary confirmations" ON public.bursary_confirmations;
CREATE POLICY "Scoped staff manage bursary confirmations"
  ON public.bursary_confirmations FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'grow_link_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'finance_officer'::public.app_role)
    OR (
      university_id IS NOT NULL
      AND public.can_manage_university(university_id)
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'grow_link_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'finance_officer'::public.app_role)
    OR (
      university_id IS NOT NULL
      AND public.can_manage_university(university_id)
    )
  );

DROP POLICY IF EXISTS "payment req docs insert" ON storage.objects;
CREATE POLICY "payment req docs insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'payment-request-documents'
    AND (
      public.is_portfolio_admin()
      OR public.has_role(auth.uid(), 'finance_officer'::public.app_role)
      OR EXISTS (
        SELECT 1
        FROM public.payment_requests pr
        WHERE split_part(name, '/', 1) = pr.id::text
          AND (
            pr.created_by = auth.uid()
            OR (
              pr.accommodation_id IS NOT NULL
              AND public.owns_accommodation(pr.accommodation_id)
            )
          )
      )
    )
  );