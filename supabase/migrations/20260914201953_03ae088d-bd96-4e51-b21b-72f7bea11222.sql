CREATE OR REPLACE FUNCTION public.student_linked_to_merchant(_merchant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.pay_schedules s
    WHERE s.merchant_id = _merchant_id AND s.student_id = public.current_student_id()
  ) OR EXISTS (
    SELECT 1 FROM public.pay_authorizations a
    WHERE a.merchant_id = _merchant_id AND a.student_id = public.current_student_id()
  );
$$;

GRANT EXECUTE ON FUNCTION public.student_linked_to_merchant(uuid) TO authenticated;

DROP POLICY IF EXISTS "Merchant reads are scoped to operators, owners and linked stude" ON public.pay_merchants;

CREATE POLICY "Merchant reads are scoped to operators, owners and linked students"
ON public.pay_merchants FOR SELECT TO authenticated
USING (
  owner_user_id = auth.uid()
  OR public.is_pay_operator()
  OR public.student_linked_to_merchant(id)
);