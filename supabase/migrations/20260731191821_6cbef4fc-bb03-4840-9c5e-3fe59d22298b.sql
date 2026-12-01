CREATE OR REPLACE FUNCTION public.tg_message_log_seed_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.message_events (message_id, status, detail, source, provider_ref, occurred_at)
  VALUES (NEW.id, NEW.status, NEW.error, 'system', NEW.provider_ref, NEW.created_at);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_message_log_seed_event ON public.message_log;
CREATE TRIGGER trg_message_log_seed_event
AFTER INSERT ON public.message_log
FOR EACH ROW EXECUTE FUNCTION public.tg_message_log_seed_event();