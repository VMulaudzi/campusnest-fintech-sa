CREATE OR REPLACE FUNCTION public.tg_mjd_after()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.kind = 'quote' THEN
    IF TG_OP = 'INSERT' AND NEW.status = 'submitted' THEN
      UPDATE maintenance_requests SET quote_status = 'submitted', quoted_cost = COALESCE(NEW.amount, quoted_cost) WHERE id = NEW.request_id;
    ELSIF NEW.status = 'approved' AND OLD.status IS DISTINCT FROM 'approved' THEN
      UPDATE maintenance_requests SET quote_status = 'approved', quoted_cost = NEW.amount WHERE id = NEW.request_id;
    ELSIF NEW.status = 'declined' AND OLD.status IS DISTINCT FROM 'declined' THEN
      UPDATE maintenance_requests SET quote_status = 'declined' WHERE id = NEW.request_id;
    END IF;
  ELSIF NEW.kind = 'invoice' AND TG_OP = 'INSERT' THEN
    UPDATE maintenance_requests SET invoice_submitted_at = COALESCE(invoice_submitted_at, now()),
      invoice_number = COALESCE(NEW.reference, invoice_number) WHERE id = NEW.request_id;
  ELSIF NEW.kind = 'invoice' AND NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid' THEN
    UPDATE maintenance_requests
      SET paid_at = COALESCE(NEW.paid_at, now()), final_cost = COALESCE(NEW.amount, final_cost),
          invoice_number = COALESCE(NEW.reference, invoice_number), status = 'paid'
      WHERE id = NEW.request_id;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.tg_mjd_require_approved_quote()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.kind = 'invoice' AND NOT EXISTS (
    SELECT 1 FROM maintenance_job_documents
    WHERE request_id = NEW.request_id AND kind = 'quote' AND status = 'approved'
  ) THEN
    RAISE EXCEPTION 'An invoice can only be sent after the landlord has approved a quote for this job';
  END IF;
  RETURN NEW;
END $function$;
REVOKE EXECUTE ON FUNCTION public.tg_mjd_require_approved_quote() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS mjd_require_approved_quote ON public.maintenance_job_documents;
CREATE TRIGGER mjd_require_approved_quote BEFORE INSERT ON public.maintenance_job_documents
FOR EACH ROW EXECUTE FUNCTION public.tg_mjd_require_approved_quote();

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.maintenance_job_documents'::regclass AND tgfoid='public.tg_mjd_after'::regproc AND (tgtype & 4) = 4) THEN
    DROP TRIGGER IF EXISTS mjd_after_insert ON public.maintenance_job_documents;
    CREATE TRIGGER mjd_after_insert AFTER INSERT ON public.maintenance_job_documents
    FOR EACH ROW EXECUTE FUNCTION public.tg_mjd_after();
  END IF;
END $$;