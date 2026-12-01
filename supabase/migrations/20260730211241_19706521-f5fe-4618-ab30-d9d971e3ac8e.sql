ALTER TABLE public.applications ADD COLUMN IF NOT EXISTS reason_detail text;
ALTER TABLE public.application_events ADD COLUMN IF NOT EXISTS reason_detail text;

CREATE OR REPLACE FUNCTION public.application_reason_allowed(_status application_status, _code text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE _status
    WHEN 'rejected'::application_status THEN _code IN (
      'incomplete_documents','fails_eligibility','no_room_available',
      'duplicate_application','misconduct_history','outstanding_balance','other')
    WHEN 'withdrawn'::application_status THEN _code IN (
      'student_withdrew','accepted_other_accommodation','deferred_studies',
      'funding_lapsed','no_longer_registered','other')
    WHEN 'waitlisted'::application_status THEN _code IN (
      'no_room_available','awaiting_documents','awaiting_funding_confirmation',
      'pending_eligibility_review','other')
    ELSE true
  END
$$;

CREATE OR REPLACE FUNCTION public.tg_application_status_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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

      IF NEW.status IN ('rejected','withdrawn','waitlisted') THEN
        IF NEW.reason_code IS NULL OR btrim(NEW.reason_code) = '' THEN
          RAISE EXCEPTION 'A reason is required when moving an application to %', NEW.status
            USING ERRCODE = '22000';
        END IF;
        IF NOT public.application_reason_allowed(NEW.status, NEW.reason_code) THEN
          RAISE EXCEPTION 'Reason "%" is not valid for status %', NEW.reason_code, NEW.status
            USING ERRCODE = '22000';
        END IF;
        IF NEW.reason_code = 'other' AND (NEW.reason_detail IS NULL OR btrim(NEW.reason_detail) = '') THEN
          RAISE EXCEPTION 'Please describe the reason when choosing "Other"'
            USING ERRCODE = '22000';
        END IF;
      ELSE
        NEW.reason_code := NULL;
        NEW.reason_detail := NULL;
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
$function$;

CREATE OR REPLACE FUNCTION public.tg_application_status_audit_upd_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.application_events (application_id, from_status, to_status, note, reason_code, reason_detail, actor_user_id, actor_email)
    VALUES (NEW.id, OLD.status, NEW.status, NEW.screening_notes, NEW.reason_code, NEW.reason_detail, auth.uid(), public._actor_email());
  END IF;
  RETURN NEW;
END $function$;