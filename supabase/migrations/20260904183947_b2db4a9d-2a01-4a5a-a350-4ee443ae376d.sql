DROP POLICY IF EXISTS "super admin updates university credits" ON public.university_credits;
CREATE POLICY "admin and finance update university credits"
  ON public.university_credits FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'finance_officer'::app_role)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'finance_officer'::app_role)
  );