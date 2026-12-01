ALTER TABLE public.service_providers ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_service_providers_owner ON public.service_providers(owner_user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_providers TO authenticated;
GRANT ALL ON public.service_providers TO service_role;

DROP POLICY IF EXISTS "accommodation providers read providers" ON public.service_providers;
CREATE POLICY "accommodation providers read providers"
ON public.service_providers FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'accommodation_provider')
  AND (owner_user_id IS NULL OR owner_user_id = auth.uid())
);

DROP POLICY IF EXISTS "accommodation providers manage own providers" ON public.service_providers;
CREATE POLICY "accommodation providers manage own providers"
ON public.service_providers FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'accommodation_provider') AND owner_user_id = auth.uid())
WITH CHECK (public.has_role(auth.uid(), 'accommodation_provider') AND owner_user_id = auth.uid());