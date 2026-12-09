DROP POLICY IF EXISTS "Owners insert assessments with an unused purchase" ON public.provider_self_assessments;
CREATE POLICY "Owners insert assessments with an unused purchase" ON public.provider_self_assessments FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid() AND (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.self_assessment_purchases p
      WHERE p.user_id = auth.uid() AND p.consumed_at IS NULL AND p.refunded_at IS NULL)
  )
);