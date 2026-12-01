ALTER TABLE public.message_log
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS read_at timestamptz,
  ADD COLUMN IF NOT EXISTS failed_at timestamptz;

CREATE TABLE IF NOT EXISTS public.message_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.message_log(id) ON DELETE CASCADE,
  status text NOT NULL,
  detail text,
  source text NOT NULL DEFAULT 'system',
  provider_ref text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS message_events_message_idx ON public.message_events(message_id, occurred_at);
CREATE INDEX IF NOT EXISTS message_log_context_idx ON public.message_log(context);

GRANT SELECT ON public.message_events TO authenticated;
GRANT ALL ON public.message_events TO service_role;

ALTER TABLE public.message_events ENABLE ROW LEVEL SECURITY;

-- Who may read the message history for a job-scoped message context
CREATE OR REPLACE FUNCTION public.can_view_job_message(_context text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _id uuid;
  _acc uuid;
BEGIN
  IF _context IS NULL OR _context NOT LIKE 'maintenance:%' THEN
    RETURN false;
  END IF;
  BEGIN
    _id := split_part(_context, ':', 2)::uuid;
  EXCEPTION WHEN others THEN
    RETURN false;
  END;
  SELECT r.accommodation_id INTO _acc FROM public.maintenance_requests r WHERE r.id = _id;
  IF _acc IS NULL AND NOT EXISTS (SELECT 1 FROM public.maintenance_requests r WHERE r.id = _id) THEN
    RETURN false;
  END IF;
  RETURN public.is_maintenance_operator(auth.uid())
      OR (_acc IS NOT NULL AND public.owns_accommodation(_acc));
END;
$$;

REVOKE ALL ON FUNCTION public.can_view_job_message(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_job_message(text) TO authenticated;

CREATE POLICY "job messages visible to operators and owners"
ON public.message_log
FOR SELECT
TO authenticated
USING (public.can_view_job_message(context));

CREATE POLICY "message events follow message visibility"
ON public.message_events
FOR SELECT
TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.message_log m
  WHERE m.id = message_events.message_id
    AND (
      m.user_id = auth.uid()
      OR public.can_view_job_message(m.context)
      OR has_role(auth.uid(), 'super_admin'::app_role)
      OR has_role(auth.uid(), 'manager'::app_role)
      OR has_role(auth.uid(), 'finance_officer'::app_role)
    )
));

-- Keep message_log's rolled-up timestamps and status in sync with events
CREATE OR REPLACE FUNCTION public.tg_message_event_rollup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.message_log m
  SET
    delivered_at = CASE WHEN NEW.status IN ('delivered','read','opened') THEN COALESCE(m.delivered_at, NEW.occurred_at) ELSE m.delivered_at END,
    read_at = CASE WHEN NEW.status IN ('read','opened') THEN COALESCE(m.read_at, NEW.occurred_at) ELSE m.read_at END,
    failed_at = CASE WHEN NEW.status IN ('failed','undelivered','bounced','complained') THEN NEW.occurred_at ELSE m.failed_at END,
    status = CASE
      WHEN NEW.status IN ('failed','undelivered','bounced','complained') THEN NEW.status
      WHEN NEW.status IN ('read','opened') THEN 'read'
      WHEN NEW.status = 'delivered' AND m.status NOT IN ('read') THEN 'delivered'
      ELSE m.status
    END
  WHERE m.id = NEW.message_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_message_event_rollup ON public.message_events;
CREATE TRIGGER trg_message_event_rollup
AFTER INSERT ON public.message_events
FOR EACH ROW EXECUTE FUNCTION public.tg_message_event_rollup();