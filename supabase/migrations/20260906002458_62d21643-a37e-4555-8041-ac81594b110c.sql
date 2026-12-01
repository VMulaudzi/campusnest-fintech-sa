ALTER TABLE public.service_providers
  ADD COLUMN IF NOT EXISTS account_user_id uuid;

CREATE INDEX IF NOT EXISTS service_providers_account_user_id_idx
  ON public.service_providers (account_user_id);

DROP POLICY IF EXISTS "provider account reads own listing" ON public.service_providers;
CREATE POLICY "provider account reads own listing"
  ON public.service_providers FOR SELECT
  TO authenticated
  USING (account_user_id = auth.uid());

DROP POLICY IF EXISTS "provider account updates own listing" ON public.service_providers;
CREATE POLICY "provider account updates own listing"
  ON public.service_providers FOR UPDATE
  TO authenticated
  USING (account_user_id = auth.uid())
  WITH CHECK (account_user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.tg_service_provider_self_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.account_user_id IS NOT NULL
     AND NEW.account_user_id = auth.uid()
     AND NOT public.is_portfolio_admin(auth.uid())
  THEN
    NEW.registration_status := OLD.registration_status;
    NEW.is_active := OLD.is_active;
    NEW.is_directory_listed := OLD.is_directory_listed;
    NEW.is_on_retainer := OLD.is_on_retainer;
    NEW.retainer_monthly_amount := OLD.retainer_monthly_amount;
    NEW.owner_user_id := OLD.owner_user_id;
    NEW.account_user_id := OLD.account_user_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tg_service_provider_self_guard ON public.service_providers;
CREATE TRIGGER tg_service_provider_self_guard
  BEFORE UPDATE ON public.service_providers
  FOR EACH ROW EXECUTE FUNCTION public.tg_service_provider_self_guard();