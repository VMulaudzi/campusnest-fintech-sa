CREATE OR REPLACE FUNCTION public.tg_accred_app_sync_accommodation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'accredited' AND COALESCE(NEW.pass_status, 'accredit') <> 'reject' THEN
    UPDATE public.accommodations a
       SET accreditation_status = 'accredited',
           accreditation_expires_on = COALESCE(NEW.valid_until, a.accreditation_expires_on)
     WHERE a.id = NEW.accommodation_id;
  ELSIF NEW.status IN ('rejected', 'expired') THEN
    UPDATE public.accommodations a
       SET accreditation_status = CASE WHEN NEW.status = 'expired' THEN 'expired' ELSE 'rejected' END
     WHERE a.id = NEW.accommodation_id
       AND a.accreditation_status = 'accredited';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_accred_app_sync_accommodation ON public.accreditation_applications;
CREATE TRIGGER trg_accred_app_sync_accommodation
AFTER INSERT OR UPDATE OF status, pass_status, reference, valid_until
ON public.accreditation_applications
FOR EACH ROW EXECUTE FUNCTION public.tg_accred_app_sync_accommodation();

UPDATE public.accommodations a
   SET accreditation_status = 'accredited',
       accreditation_expires_on = COALESCE(a.accreditation_expires_on, app.valid_until)
  FROM public.accreditation_applications app
 WHERE app.accommodation_id = a.id
   AND app.status = 'accredited'
   AND COALESCE(app.pass_status, 'accredit') <> 'reject'
   AND (app.valid_until IS NULL OR app.valid_until >= CURRENT_DATE)
   AND a.accreditation_status IS DISTINCT FROM 'accredited';