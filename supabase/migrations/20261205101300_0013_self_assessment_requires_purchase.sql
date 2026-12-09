DROP POLICY IF EXISTS "Owners manage their own self-assessments" ON public.provider_self_assessments;
CREATE POLICY "Owners read own self-assessments" ON public.provider_self_assessments FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Owners update own self-assessments" ON public.provider_self_assessments FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Owners delete own self-assessments" ON public.provider_self_assessments FOR DELETE TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Owners insert assessments with an unused purchase" ON public.provider_self_assessments FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid() AND (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR EXISTS (SELECT 1 FROM public.self_assessment_purchases p
      WHERE p.user_id = auth.uid() AND p.consumed_at IS NULL AND p.refunded_at IS NULL AND p.status IN ('paid','completed'))
  )
);