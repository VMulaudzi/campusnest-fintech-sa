CREATE OR REPLACE FUNCTION public.tg_accred_app_sync_accommodation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status::text = 'accredited'
     AND COALESCE(NEW.pass_status::text, 'accredit') <> 'reject' THEN
    UPDATE public.accommodations
       SET accreditation_status = 'accredited'::public.accreditation_status,
           accreditation_expires_on = COALESCE(NEW.valid_until, accreditation_expires_on)
     WHERE id = NEW.accommodation_id;
  ELSIF NEW.status::text IN ('rejected', 'expired') THEN
    UPDATE public.accommodations
       SET accreditation_status = CASE
             WHEN NEW.status::text = 'expired' THEN 'expired'::public.accreditation_status
             ELSE 'rejected'::public.accreditation_status
           END
     WHERE id = NEW.accommodation_id
       AND accreditation_status = 'accredited'::public.accreditation_status;
  END IF;
  RETURN NEW;
END;
$$;
