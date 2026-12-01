-- 1. Lease document updates must validate the destination path as well as the source.
DROP POLICY IF EXISTS "lease_docs_storage_update" ON storage.objects;
CREATE POLICY "lease_docs_storage_update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'lease-documents'
    AND (public.owns_accommodation(((storage.foldername(name))[1])::uuid) OR public.is_portfolio_admin())
  )
  WITH CHECK (
    bucket_id = 'lease-documents'
    AND (public.owns_accommodation(((storage.foldername(name))[1])::uuid) OR public.is_portfolio_admin())
  );

-- 2. Merchant rows carry contact and bank reference details: scope reads.
DROP POLICY IF EXISTS "Signed-in users can see active merchants" ON public.pay_merchants;
CREATE POLICY "Merchant reads are scoped to operators, owners and linked students"
  ON public.pay_merchants FOR SELECT TO authenticated
  USING (
    owner_user_id = auth.uid()
    OR public.is_pay_operator()
    OR EXISTS (
      SELECT 1 FROM public.pay_schedules s
      WHERE s.merchant_id = pay_merchants.id
        AND s.student_id = public.current_student_id()
    )
    OR EXISTS (
      SELECT 1 FROM public.pay_authorizations a
      WHERE a.merchant_id = pay_merchants.id
        AND a.student_id = public.current_student_id()
    )
  );