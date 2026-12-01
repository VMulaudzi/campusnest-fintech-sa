ALTER TABLE public.service_providers
  ADD COLUMN IF NOT EXISTS registration_status text NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS is_directory_listed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS service_areas text,
  ADD COLUMN IF NOT EXISTS about text,
  ADD COLUMN IF NOT EXISTS registered_at timestamptz;

ALTER TABLE public.service_providers
  DROP CONSTRAINT IF EXISTS service_providers_registration_status_check;
ALTER TABLE public.service_providers
  ADD CONSTRAINT service_providers_registration_status_check
  CHECK (registration_status IN ('pending','approved','declined'));

DROP POLICY IF EXISTS "accommodation providers read providers" ON public.service_providers;
CREATE POLICY "accommodation providers read providers"
ON public.service_providers FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'accommodation_provider'::app_role)
  AND (
    owner_user_id IS NULL
    OR owner_user_id = auth.uid()
    OR (is_directory_listed AND registration_status = 'approved')
  )
);

CREATE TABLE IF NOT EXISTS public.provider_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL DEFAULT auth.uid(),
  provider_id uuid NOT NULL REFERENCES public.service_providers(id) ON DELETE CASCADE,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE CASCADE,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, provider_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_preferences TO authenticated;
GRANT ALL ON public.provider_preferences TO service_role;

ALTER TABLE public.provider_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owners manage own preferred providers"
ON public.provider_preferences FOR ALL TO authenticated
USING (owner_user_id = auth.uid())
WITH CHECK (owner_user_id = auth.uid());

CREATE POLICY "admins manage preferred providers"
ON public.provider_preferences FOR ALL TO authenticated
USING (has_role(auth.uid(),'super_admin'::app_role) OR has_role(auth.uid(),'campus_admin'::app_role) OR has_role(auth.uid(),'manager'::app_role))
WITH CHECK (has_role(auth.uid(),'super_admin'::app_role) OR has_role(auth.uid(),'campus_admin'::app_role) OR has_role(auth.uid(),'manager'::app_role));

CREATE TRIGGER provider_preferences_set_updated_at
BEFORE UPDATE ON public.provider_preferences
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();