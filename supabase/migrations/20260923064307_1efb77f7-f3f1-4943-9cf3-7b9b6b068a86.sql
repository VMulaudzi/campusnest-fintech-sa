ALTER TABLE public.provider_preferences DROP CONSTRAINT IF EXISTS provider_preferences_owner_user_id_provider_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS provider_preferences_owner_provider_accom_key
  ON public.provider_preferences (owner_user_id, provider_id, COALESCE(accommodation_id, '00000000-0000-0000-0000-000000000000'::uuid));