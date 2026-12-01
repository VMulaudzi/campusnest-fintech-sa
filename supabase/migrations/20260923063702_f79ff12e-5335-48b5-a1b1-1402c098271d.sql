ALTER TABLE public.maintenance_requests
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz,
  ADD COLUMN IF NOT EXISTS scheduled_for timestamptz,
  ADD COLUMN IF NOT EXISTS work_started_at timestamptz;

UPDATE public.maintenance_requests
   SET assigned_at = COALESCE(assigned_at, created_at)
 WHERE assigned_provider_id IS NOT NULL AND assigned_at IS NULL;

CREATE OR REPLACE FUNCTION public.tg_maintenance_stamp_workflow()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.assigned_provider_id IS NOT NULL AND NEW.assigned_at IS NULL THEN
      NEW.assigned_at := now();
    END IF;
    IF NEW.status = 'in_progress'::maintenance_status AND NEW.work_started_at IS NULL THEN
      NEW.work_started_at := now();
    END IF;
    IF NEW.status = 'completed'::maintenance_status AND NEW.completed_at IS NULL THEN
      NEW.completed_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.assigned_provider_id IS DISTINCT FROM OLD.assigned_provider_id THEN
    IF NEW.assigned_provider_id IS NULL THEN
      NEW.assigned_at := NULL;
      NEW.provider_acknowledged_at := NULL;
    ELSE
      NEW.assigned_at := now();
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'in_progress'::maintenance_status AND NEW.work_started_at IS NULL THEN
      NEW.work_started_at := now();
    END IF;
    IF NEW.status = 'completed'::maintenance_status AND NEW.completed_at IS NULL THEN
      NEW.completed_at := now();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tg_maintenance_stamp_workflow ON public.maintenance_requests;
CREATE TRIGGER tg_maintenance_stamp_workflow
BEFORE INSERT OR UPDATE ON public.maintenance_requests
FOR EACH ROW EXECUTE FUNCTION public.tg_maintenance_stamp_workflow();

CREATE OR REPLACE FUNCTION public.contractor_schedule_visit(_request_id uuid, _scheduled_for timestamptz)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.maintenance_requests
     SET scheduled_for = _scheduled_for,
         provider_acknowledged_at = COALESCE(provider_acknowledged_at, now()),
         status = CASE WHEN status = 'open'::maintenance_status
                       THEN 'assigned'::maintenance_status ELSE status END,
         updated_at = now()
   WHERE id = _request_id
     AND public.is_assigned_contractor(assigned_provider_id)
     AND status NOT IN ('paid'::maintenance_status, 'cancelled'::maintenance_status);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This job is not assigned to your account, or it is already closed.';
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.contractor_schedule_visit(uuid, timestamptz) TO authenticated;