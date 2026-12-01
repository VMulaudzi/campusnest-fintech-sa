DROP POLICY IF EXISTS "maintenance reporters read accommodation names" ON public.accommodations;
CREATE POLICY "maintenance reporters read accommodation names"
  ON public.accommodations FOR SELECT
  TO authenticated
  USING (public._actor_email() IS NOT NULL);