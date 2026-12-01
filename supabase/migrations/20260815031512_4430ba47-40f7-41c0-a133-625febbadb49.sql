CREATE OR REPLACE FUNCTION public.tg_provider_application_referral_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_code text;
  v_reseller uuid;
BEGIN
  -- The public "list your property" form stores the shared link's code in notes.
  v_code := (regexp_match(COALESCE(NEW.notes, ''), 'Referral code:\s*([A-Za-z0-9-]{2,40})'))[1];
  IF v_code IS NULL THEN RETURN NEW; END IF;

  SELECT id INTO v_reseller FROM public.resellers
   WHERE upper(code) = upper(trim(v_code)) AND status = 'active'
   LIMIT 1;
  IF v_reseller IS NULL THEN RETURN NEW; END IF;

  IF EXISTS (
    SELECT 1 FROM public.reseller_referrals WHERE provider_application_id = NEW.id
  ) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.reseller_referrals (
    reseller_id, provider_application_id, accommodation_id, company_name,
    property_name, contact_person, contact_email, contact_phone, status, notes
  ) VALUES (
    v_reseller, NEW.id, NEW.accommodation_id, COALESCE(NEW.company_name, 'Provider'),
    NEW.property_name, NEW.contact_person, NEW.contact_email, NEW.contact_phone,
    'signed_up', 'Attributed from referral link ' || upper(trim(v_code))
  );

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_provider_application_referral_link ON public.provider_applications;
CREATE TRIGGER trg_provider_application_referral_link
AFTER INSERT ON public.provider_applications
FOR EACH ROW EXECUTE FUNCTION public.tg_provider_application_referral_link();

REVOKE ALL ON FUNCTION public.tg_provider_application_referral_link() FROM PUBLIC, anon, authenticated;