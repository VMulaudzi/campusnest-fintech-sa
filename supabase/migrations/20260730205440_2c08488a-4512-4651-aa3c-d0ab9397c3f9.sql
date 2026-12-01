
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS under_review_at timestamptz,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS rejected_at timestamptz,
  ADD COLUMN IF NOT EXISTS waitlisted_at timestamptz,
  ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz,
  ADD COLUMN IF NOT EXISTS allocated_at timestamptz;

-- Allowed transitions
CREATE OR REPLACE FUNCTION public.application_transition_allowed(_from public.application_status, _to public.application_status)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE _from
    WHEN 'submitted'      THEN _to IN ('under_review','rejected','withdrawn')
    WHEN 'under_review'   THEN _to IN ('approved','rejected','waitlisted','withdrawn')
    WHEN 'waitlisted'     THEN _to IN ('under_review','approved','rejected','withdrawn')
    WHEN 'approved'       THEN _to IN ('room_allocated','rejected','withdrawn')
    WHEN 'room_allocated' THEN _to IN ('approved','withdrawn')
    WHEN 'rejected'       THEN _to IN ('under_review')
    WHEN 'withdrawn'      THEN _to IN ('under_review')
    ELSE false
  END
$$;

-- Which roles may perform a given transition
CREATE OR REPLACE FUNCTION public.can_transition_application(_user_id uuid, _application_id uuid, _to public.application_status)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _is_owner boolean;
BEGIN
  IF _user_id IS NULL THEN
    RETURN true; -- server/system contexts
  END IF;
  IF public.has_role(_user_id, 'super_admin') THEN
    RETURN true;
  END IF;

  -- Decision-makers
  IF _to IN ('approved','rejected','room_allocated')
     AND (public.has_role(_user_id, 'manager') OR public.has_role(_user_id, 'campus_admin')) THEN
    RETURN true;
  END IF;

  -- Screeners
  IF _to IN ('under_review','waitlisted')
     AND (public.has_role(_user_id, 'manager') OR public.has_role(_user_id, 'campus_admin')
          OR public.has_role(_user_id, 'university_staff')) THEN
    RETURN true;
  END IF;

  -- Students may withdraw their own application
  IF _to = 'withdrawn' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.applications a
      WHERE a.id = _application_id AND public.is_student_owner(a.student_id)
    ) INTO _is_owner;
    IF _is_owner THEN RETURN true; END IF;
    IF public.has_role(_user_id, 'manager') OR public.has_role(_user_id, 'campus_admin') THEN
      RETURN true;
    END IF;
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.can_transition_application(uuid, uuid, public.application_status) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_transition_application(uuid, uuid, public.application_status) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.application_transition_allowed(public.application_status, public.application_status) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.application_transition_allowed(public.application_status, public.application_status) TO authenticated, service_role;

-- Guard + timestamp stamping
CREATE OR REPLACE FUNCTION public.tg_application_status_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _sync boolean := coalesce(current_setting('app.allocation_sync', true), 'off') = 'on';
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT _sync THEN
      IF NOT public.application_transition_allowed(OLD.status, NEW.status) THEN
        RAISE EXCEPTION 'Invalid application transition: % -> %', OLD.status, NEW.status
          USING ERRCODE = '22000';
      END IF;
      IF NOT public.can_transition_application(auth.uid(), NEW.id, NEW.status) THEN
        RAISE EXCEPTION 'You do not have permission to move this application to %', NEW.status
          USING ERRCODE = '42501';
      END IF;
    END IF;

    NEW.under_review_at := CASE WHEN NEW.status = 'under_review'   THEN now() ELSE NEW.under_review_at END;
    NEW.approved_at     := CASE WHEN NEW.status = 'approved'       THEN now() ELSE NEW.approved_at END;
    NEW.rejected_at     := CASE WHEN NEW.status = 'rejected'       THEN now() ELSE NEW.rejected_at END;
    NEW.waitlisted_at   := CASE WHEN NEW.status = 'waitlisted'     THEN now() ELSE NEW.waitlisted_at END;
    NEW.withdrawn_at    := CASE WHEN NEW.status = 'withdrawn'      THEN now() ELSE NEW.withdrawn_at END;
    NEW.allocated_at    := CASE WHEN NEW.status = 'room_allocated' THEN now() ELSE NEW.allocated_at END;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tg_application_status_guard ON public.applications;
CREATE TRIGGER tg_application_status_guard
  BEFORE UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.tg_application_status_guard();

-- Keep application status in sync with room allocation
CREATE OR REPLACE FUNCTION public.tg_allocation_sync_application()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.application_id IS NULL THEN
    RETURN NEW;
  END IF;

  PERFORM set_config('app.allocation_sync', 'on', true);

  IF NEW.status IN ('pending','active') THEN
    UPDATE public.applications
       SET status = 'room_allocated'
     WHERE id = NEW.application_id
       AND status IN ('approved','waitlisted','under_review');
  ELSIF NEW.status IN ('cancelled','ended') THEN
    UPDATE public.applications
       SET status = 'approved'
     WHERE id = NEW.application_id
       AND status = 'room_allocated';
  END IF;

  PERFORM set_config('app.allocation_sync', 'off', true);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tg_allocation_sync_application ON public.allocations;
CREATE TRIGGER tg_allocation_sync_application
  AFTER INSERT OR UPDATE OF status ON public.allocations
  FOR EACH ROW EXECUTE FUNCTION public.tg_allocation_sync_application();
