CREATE OR REPLACE FUNCTION public.tg_coach_health_check_alert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _admins uuid[];
  _excerpt text;
  _recent boolean;
BEGIN
  -- only alert for failures raised by the in-app Coach health check panel
  IF COALESCE(NEW.context->>'healthCheck', '') = '' THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.notifications n
    WHERE n.event_type = 'coach_health_check_failed'
      AND n.created_at > now() - interval '15 minutes'
      AND n.metadata->>'stage' = NEW.stage
  ) INTO _recent;
  IF _recent THEN
    RETURN NEW;
  END IF;

  SELECT array_agg(user_id) INTO _admins
  FROM public.user_roles WHERE role = 'super_admin';

  IF _admins IS NULL OR array_length(_admins, 1) IS NULL THEN
    RETURN NEW;
  END IF;

  _excerpt := left(COALESCE(NEW.error_message, 'Unknown error'), 180);

  PERFORM public._notify_users(
    _admins,
    'system',
    'coach_health_check_failed',
    CASE WHEN NEW.is_permission_error
      THEN 'Coach health check failed (permission error)'
      ELSE 'Coach health check failed' END,
    'Step "' || COALESCE(NEW.context->>'healthCheck', 'unknown') || '" failed at stage ' || NEW.stage || ': ' || _excerpt,
    '/admin/coach-errors',
    jsonb_build_object(
      'stage', NEW.stage,
      'health_check_step', NEW.context->>'healthCheck',
      'error_code', NEW.error_code,
      'is_permission_error', NEW.is_permission_error,
      'coach_error_log_id', NEW.id
    )
  );

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_coach_health_check_alert ON public.coach_error_log;
CREATE TRIGGER trg_coach_health_check_alert
AFTER INSERT ON public.coach_error_log
FOR EACH ROW EXECUTE FUNCTION public.tg_coach_health_check_alert();

REVOKE ALL ON FUNCTION public.tg_coach_health_check_alert() FROM PUBLIC, anon, authenticated;