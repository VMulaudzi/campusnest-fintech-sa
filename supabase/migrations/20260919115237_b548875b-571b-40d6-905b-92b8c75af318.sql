CREATE OR REPLACE FUNCTION public.tg_service_provider_self_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.account_user_id IS NOT NULL
     AND NEW.account_user_id = auth.uid()
     AND NOT public.is_portfolio_admin()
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
$function$;