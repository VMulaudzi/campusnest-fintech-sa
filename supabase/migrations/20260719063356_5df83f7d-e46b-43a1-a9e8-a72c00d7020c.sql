
DROP TRIGGER IF EXISTS tg_application_status_audit ON public.applications;

CREATE OR REPLACE FUNCTION public.tg_application_status_audit_ins()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.application_events (application_id, from_status, to_status, note, actor_user_id, actor_email)
  VALUES (NEW.id, NULL, NEW.status, 'Application submitted', auth.uid(), public._actor_email());
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.tg_application_status_audit_upd()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.reviewed_at := now();
    NEW.reviewed_by := auth.uid();
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.tg_application_status_audit_upd_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.application_events (application_id, from_status, to_status, note, reason_code, actor_user_id, actor_email)
    VALUES (NEW.id, OLD.status, NEW.status, NEW.screening_notes, NEW.reason_code, auth.uid(), public._actor_email());
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER tg_application_status_audit_ins
  AFTER INSERT ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.tg_application_status_audit_ins();

CREATE TRIGGER tg_application_status_audit_upd
  BEFORE UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.tg_application_status_audit_upd();

CREATE TRIGGER tg_application_status_audit_upd_after
  AFTER UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.tg_application_status_audit_upd_after();
