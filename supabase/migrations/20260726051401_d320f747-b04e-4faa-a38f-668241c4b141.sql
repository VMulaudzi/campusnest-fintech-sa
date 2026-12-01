-- Safe, limited accommodation directory for maintenance forms
DROP POLICY IF EXISTS "maintenance reporters read accommodation names" ON public.accommodations;

CREATE OR REPLACE VIEW public.maintenance_accommodation_options AS
SELECT id, name
FROM public.accommodations;

GRANT SELECT ON public.maintenance_accommodation_options TO authenticated;
GRANT SELECT ON public.maintenance_accommodation_options TO service_role;

-- Restore admin/staff visibility for operational pages while keeping writes restricted
DROP POLICY IF EXISTS "admin accommodations" ON public.accommodations;
CREATE POLICY "accommodation operators can read accommodations"
ON public.accommodations
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
);
CREATE POLICY "accommodation admins can manage accommodations"
ON public.accommodations
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
);

DROP POLICY IF EXISTS "admin rooms" ON public.rooms;
CREATE POLICY "operators can read rooms"
ON public.rooms
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
);
CREATE POLICY "room admins can manage rooms"
ON public.rooms
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
);

DROP POLICY IF EXISTS "admin students" ON public.students;
CREATE POLICY "operators can read students"
ON public.students
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
);
CREATE POLICY "student admins can manage students"
ON public.students
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
);

DROP POLICY IF EXISTS "admin applications" ON public.applications;
CREATE POLICY "operators can read applications"
ON public.applications
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
);
CREATE POLICY "application admins can manage applications"
ON public.applications
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
);

DROP POLICY IF EXISTS "admin allocations" ON public.allocations;
CREATE POLICY "operators can read allocations"
ON public.allocations
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
);
CREATE POLICY "allocation admins can manage allocations"
ON public.allocations
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
);

DROP POLICY IF EXISTS "admin providers" ON public.service_providers;
DROP POLICY IF EXISTS "maintenance staff read providers" ON public.service_providers;
CREATE POLICY "maintenance staff can read providers"
ON public.service_providers
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
);
CREATE POLICY "provider admins can manage providers"
ON public.service_providers
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
);

-- Maintenance workflow fields
ALTER TABLE public.maintenance_requests
  ADD COLUMN IF NOT EXISTS due_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS completion_submitted_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS completion_approved_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS completion_approved_by uuid,
  ADD COLUMN IF NOT EXISTS completion_approval_notes text;

-- Audit history per maintenance request
CREATE TABLE IF NOT EXISTS public.maintenance_request_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.maintenance_requests(id) ON DELETE CASCADE,
  action text NOT NULL,
  actor_user_id uuid,
  actor_email text,
  summary text NOT NULL,
  old_value jsonb,
  new_value jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT ON public.maintenance_request_audit TO authenticated;
GRANT ALL ON public.maintenance_request_audit TO service_role;

ALTER TABLE public.maintenance_request_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "maintenance staff read audit history" ON public.maintenance_request_audit;
CREATE POLICY "maintenance staff read audit history"
ON public.maintenance_request_audit
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'manager'::public.app_role)
  OR public.has_role(auth.uid(), 'university_staff'::public.app_role)
);

CREATE OR REPLACE FUNCTION public.tg_maintenance_request_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _actor uuid := auth.uid();
  _email text := public._actor_email();
  _action text;
  _summary text;
  _old jsonb := '{}'::jsonb;
  _new jsonb := '{}'::jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.maintenance_request_audit (request_id, action, actor_user_id, actor_email, summary, new_value)
    VALUES (NEW.id, 'created', _actor, _email, 'Maintenance request created', to_jsonb(NEW));
    RETURN NEW;
  END IF;

  IF NEW.assigned_provider_id IS DISTINCT FROM OLD.assigned_provider_id THEN
    _action := 'provider_assigned';
    _summary := 'Service provider assignment changed';
    _old := _old || jsonb_build_object('assigned_provider_id', OLD.assigned_provider_id);
    _new := _new || jsonb_build_object('assigned_provider_id', NEW.assigned_provider_id);
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    _action := COALESCE(_action, 'status_changed');
    _summary := COALESCE(_summary, 'Status changed from ' || OLD.status::text || ' to ' || NEW.status::text);
    _old := _old || jsonb_build_object('status', OLD.status);
    _new := _new || jsonb_build_object('status', NEW.status);
  END IF;

  IF NEW.due_at IS DISTINCT FROM OLD.due_at THEN
    _action := COALESCE(_action, 'due_date_changed');
    _summary := COALESCE(_summary, 'Due date changed');
    _old := _old || jsonb_build_object('due_at', OLD.due_at);
    _new := _new || jsonb_build_object('due_at', NEW.due_at);
  END IF;

  IF NEW.quoted_cost IS DISTINCT FROM OLD.quoted_cost OR NEW.final_cost IS DISTINCT FROM OLD.final_cost THEN
    _action := COALESCE(_action, 'cost_changed');
    _summary := COALESCE(_summary, 'Cost details changed');
    _old := _old || jsonb_build_object('quoted_cost', OLD.quoted_cost, 'final_cost', OLD.final_cost);
    _new := _new || jsonb_build_object('quoted_cost', NEW.quoted_cost, 'final_cost', NEW.final_cost);
  END IF;

  IF NEW.completion_submitted_at IS DISTINCT FROM OLD.completion_submitted_at THEN
    _action := COALESCE(_action, 'completion_submitted');
    _summary := COALESCE(_summary, 'Provider submitted completion');
    _old := _old || jsonb_build_object('completion_submitted_at', OLD.completion_submitted_at);
    _new := _new || jsonb_build_object('completion_submitted_at', NEW.completion_submitted_at, 'completed_by_name', NEW.completed_by_name);
  END IF;

  IF NEW.completion_approved_at IS DISTINCT FROM OLD.completion_approved_at THEN
    _action := COALESCE(_action, 'completion_approved');
    _summary := COALESCE(_summary, 'Completion approved');
    _old := _old || jsonb_build_object('completion_approved_at', OLD.completion_approved_at);
    _new := _new || jsonb_build_object('completion_approved_at', NEW.completion_approved_at, 'completion_approval_notes', NEW.completion_approval_notes);
  END IF;

  IF _action IS NOT NULL THEN
    INSERT INTO public.maintenance_request_audit (request_id, action, actor_user_id, actor_email, summary, old_value, new_value)
    VALUES (NEW.id, _action, _actor, _email, _summary, NULLIF(_old, '{}'::jsonb), NULLIF(_new, '{}'::jsonb));
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS tg_maintenance_request_audit ON public.maintenance_requests;
CREATE TRIGGER tg_maintenance_request_audit
AFTER INSERT OR UPDATE ON public.maintenance_requests
FOR EACH ROW EXECUTE FUNCTION public.tg_maintenance_request_audit();

CREATE OR REPLACE FUNCTION public.provider_complete_maintenance_request(_token uuid, _notes text DEFAULT NULL::text, _completed_by_name text DEFAULT NULL::text, _final_cost numeric DEFAULT NULL::numeric)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _id uuid;
BEGIN
  UPDATE public.maintenance_requests
     SET status = 'completed'::maintenance_status,
         completion_submitted_at = COALESCE(completion_submitted_at, now()),
         completed_at = COALESCE(completed_at, now()),
         provider_notes = COALESCE(_notes, provider_notes),
         completed_by_name = COALESCE(_completed_by_name, completed_by_name),
         final_cost = COALESCE(_final_cost, final_cost),
         updated_at = now()
   WHERE completion_token = _token
     AND status <> 'cancelled'::maintenance_status
  RETURNING id INTO _id;

  IF _id IS NULL THEN
    RAISE EXCEPTION 'Invalid or expired completion link';
  END IF;
  RETURN _id;
END;
$function$;