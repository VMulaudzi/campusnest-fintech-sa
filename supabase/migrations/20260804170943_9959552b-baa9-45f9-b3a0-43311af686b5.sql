CREATE SEQUENCE IF NOT EXISTS public.accreditation_reference_seq;

CREATE OR REPLACE FUNCTION public.tg_accred_app_autoreference()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'accredited'::accreditation_app_status
     AND (NEW.reference IS NULL OR btrim(NEW.reference) = '') THEN
    NEW.reference := 'GL-ACC-' || to_char(now(), 'YYYY') || '-' ||
      lpad(nextval('public.accreditation_reference_seq')::text, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS accred_app_autoreference ON public.accreditation_applications;
CREATE TRIGGER accred_app_autoreference
BEFORE INSERT OR UPDATE OF status ON public.accreditation_applications
FOR EACH ROW EXECUTE FUNCTION public.tg_accred_app_autoreference();