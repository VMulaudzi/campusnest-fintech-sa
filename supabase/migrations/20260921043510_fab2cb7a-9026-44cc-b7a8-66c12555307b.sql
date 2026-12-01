
ALTER TABLE public.service_providers
  ADD COLUMN IF NOT EXISTS accepts_new_jobs boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS retainer_requested boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS retainer_requested_amount numeric,
  ADD COLUMN IF NOT EXISTS retainer_request_notes text,
  ADD COLUMN IF NOT EXISTS retainer_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS retainer_request_status text NOT NULL DEFAULT 'none';

CREATE OR REPLACE FUNCTION public.tg_service_provider_self_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.account_user_id IS NOT NULL
     AND NEW.account_user_id = auth.uid()
     AND NOT public.is_portfolio_admin()
  THEN
    NEW.registration_status := OLD.registration_status;
    NEW.is_active := OLD.is_active;
    NEW.is_directory_listed := OLD.is_directory_listed;
    NEW.is_on_retainer := OLD.is_on_retainer;
    NEW.retainer_monthly_amount := OLD.retainer_monthly_amount;
    NEW.owner_user_id := OLD.owner_user_id;
    NEW.account_user_id := OLD.account_user_id;
    NEW.retainer_request_status := OLD.retainer_request_status;
    IF NEW.retainer_requested IS DISTINCT FROM OLD.retainer_requested
       OR NEW.retainer_requested_amount IS DISTINCT FROM OLD.retainer_requested_amount THEN
      NEW.retainer_requested_at := now();
      NEW.retainer_request_status := CASE WHEN NEW.retainer_requested THEN 'pending' ELSE 'none' END;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.current_contractor_id()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT id FROM public.service_providers WHERE account_user_id = auth.uid() LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.is_assigned_contractor(_provider_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT _provider_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.service_providers
       WHERE id = _provider_id AND account_user_id = auth.uid()
     )
$$;

DROP POLICY IF EXISTS "assigned contractor reads own jobs" ON public.maintenance_requests;
CREATE POLICY "assigned contractor reads own jobs"
  ON public.maintenance_requests FOR SELECT TO authenticated
  USING (public.is_assigned_contractor(assigned_provider_id));

-- Contractor job actions (security definer, scoped to their own assignments)
CREATE OR REPLACE FUNCTION public.contractor_confirm_visit(_request_id uuid, _accepted_by text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.maintenance_requests
     SET provider_acknowledged_at = COALESCE(provider_acknowledged_at, now()),
         provider_accepted_by = COALESCE(NULLIF(trim(_accepted_by), ''), provider_accepted_by),
         status = CASE WHEN status = 'open' THEN 'assigned'::maintenance_status ELSE status END,
         updated_at = now()
   WHERE id = _request_id
     AND public.is_assigned_contractor(assigned_provider_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This job is not assigned to your account.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.contractor_update_job_status(
  _request_id uuid, _status text, _notes text DEFAULT NULL, _completed_by_name text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_status maintenance_status;
BEGIN
  IF _status NOT IN ('assigned','in_progress','awaiting_parts','completed') THEN
    RAISE EXCEPTION 'You can only set a job to assigned, in progress, awaiting parts or completed.';
  END IF;
  v_status := _status::maintenance_status;

  UPDATE public.maintenance_requests
     SET status = v_status,
         provider_notes = COALESCE(NULLIF(trim(_notes), ''), provider_notes),
         completed_by_name = CASE WHEN v_status = 'completed'
           THEN COALESCE(NULLIF(trim(_completed_by_name), ''), completed_by_name) ELSE completed_by_name END,
         completion_submitted_at = CASE WHEN v_status = 'completed'
           THEN COALESCE(completion_submitted_at, now()) ELSE completion_submitted_at END,
         completed_at = CASE WHEN v_status = 'completed'
           THEN COALESCE(completed_at, now()) ELSE completed_at END,
         updated_at = now()
   WHERE id = _request_id
     AND public.is_assigned_contractor(assigned_provider_id)
     AND status NOT IN ('paid','cancelled');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This job is not assigned to your account, or it is already closed.';
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.provider_student_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES public.service_providers(id) ON DELETE CASCADE,
  maintenance_request_id uuid REFERENCES public.maintenance_requests(id) ON DELETE SET NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_student_ratings TO authenticated;
GRANT ALL ON public.provider_student_ratings TO service_role;

ALTER TABLE public.provider_student_ratings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "contractor manages own ratings" ON public.provider_student_ratings;
CREATE POLICY "contractor manages own ratings"
  ON public.provider_student_ratings FOR ALL TO authenticated
  USING (public.is_assigned_contractor(provider_id))
  WITH CHECK (public.is_assigned_contractor(provider_id));

DROP POLICY IF EXISTS "staff read provider ratings" ON public.provider_student_ratings;
CREATE POLICY "staff read provider ratings"
  ON public.provider_student_ratings FOR SELECT TO authenticated
  USING (public.is_portfolio_admin());

DROP TRIGGER IF EXISTS update_provider_student_ratings_updated_at ON public.provider_student_ratings;
CREATE TRIGGER update_provider_student_ratings_updated_at
  BEFORE UPDATE ON public.provider_student_ratings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Jobs list for the contractor console, with residence/room context they cannot read directly.
CREATE OR REPLACE FUNCTION public.contractor_my_jobs()
RETURNS TABLE (
  id uuid, job_card_number text, title text, description text,
  category text, priority text, status text,
  accommodation_id uuid, accommodation_name text, room_label text, common_area text,
  student_id uuid, student_name text,
  due_at timestamptz, created_at timestamptz,
  provider_acknowledged_at timestamptz, completed_at timestamptz,
  provider_notes text, quoted_cost numeric, final_cost numeric,
  my_rating smallint
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT m.id, m.job_card_number, m.title, m.description,
         m.category::text, m.priority::text, m.status::text,
         m.accommodation_id, a.name, r.room_number, m.common_area,
         m.student_id, btrim(coalesce(s.first_name,'') || ' ' || coalesce(s.last_name,'')),
         m.due_at, m.created_at, m.provider_acknowledged_at, m.completed_at,
         m.provider_notes, m.quoted_cost, m.final_cost,
         (SELECT pr.rating FROM public.provider_student_ratings pr
           WHERE pr.maintenance_request_id = m.id
             AND pr.provider_id = m.assigned_provider_id
           ORDER BY pr.created_at DESC LIMIT 1)
    FROM public.maintenance_requests m
    LEFT JOIN public.accommodations a ON a.id = m.accommodation_id
    LEFT JOIN public.rooms r ON r.id = m.room_id
    LEFT JOIN public.students s ON s.id = m.student_id
   WHERE m.assigned_provider_id = public.current_contractor_id()
     AND public.current_contractor_id() IS NOT NULL
   ORDER BY m.created_at DESC
   LIMIT 300
$$;

REVOKE ALL ON FUNCTION public.contractor_my_jobs() FROM public;
GRANT EXECUTE ON FUNCTION public.contractor_my_jobs() TO authenticated;
REVOKE ALL ON FUNCTION public.contractor_confirm_visit(uuid, text) FROM public;
GRANT EXECUTE ON FUNCTION public.contractor_confirm_visit(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.contractor_update_job_status(uuid, text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.contractor_update_job_status(uuid, text, text, text) TO authenticated;
