
ALTER TABLE public.maintenance_requests
  ADD COLUMN IF NOT EXISTS completion_token uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS provider_notes text,
  ADD COLUMN IF NOT EXISTS completed_by_name text;

CREATE UNIQUE INDEX IF NOT EXISTS maintenance_requests_completion_token_key
  ON public.maintenance_requests(completion_token);

CREATE OR REPLACE FUNCTION public.provider_get_maintenance_request(_token uuid)
RETURNS TABLE (
  id uuid,
  title text,
  description text,
  priority text,
  status text,
  category text,
  area_type text,
  common_area text,
  accommodation_name text,
  room_number text,
  reporter_name text,
  reporter_role text,
  provider_name text,
  provider_notes text,
  completed_at timestamptz,
  completed_by_name text,
  created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    r.id, r.title, r.description, r.priority::text, r.status::text,
    r.category::text, r.area_type::text, r.common_area,
    a.name, ro.room_number,
    r.reporter_name, r.reporter_role::text,
    sp.name, r.provider_notes, r.completed_at, r.completed_by_name, r.created_at
  FROM public.maintenance_requests r
  LEFT JOIN public.accommodations a ON a.id = r.accommodation_id
  LEFT JOIN public.rooms ro         ON ro.id = r.room_id
  LEFT JOIN public.service_providers sp ON sp.id = r.assigned_provider_id
  WHERE r.completion_token = _token
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.provider_get_maintenance_request(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provider_get_maintenance_request(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.provider_complete_maintenance_request(
  _token uuid,
  _notes text DEFAULT NULL,
  _completed_by_name text DEFAULT NULL,
  _final_cost numeric DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
  UPDATE public.maintenance_requests
     SET status = 'completed'::maintenance_status,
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
END; $$;

REVOKE ALL ON FUNCTION public.provider_complete_maintenance_request(uuid, text, text, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provider_complete_maintenance_request(uuid, text, text, numeric) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.tg_maintenance_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _recipients uuid[];
  _admins uuid[];
  _student_user uuid;
  _link text;
  _event text;
  _provider_name text;
BEGIN
  _link := '/admin/maintenance?focus=' || NEW.id::text;

  SELECT array_agg(user_id) INTO _admins
    FROM public.user_roles
    WHERE role IN ('super_admin'::app_role, 'campus_admin'::app_role);

  IF NEW.student_id IS NOT NULL THEN
    SELECT u.id INTO _student_user
      FROM public.students s
      JOIN auth.users u ON lower(u.email) = lower(s.email)
     WHERE s.id = NEW.student_id
     LIMIT 1;
  END IF;

  _recipients := ARRAY(SELECT DISTINCT unnest(
    COALESCE(_admins, ARRAY[]::uuid[]) ||
    CASE WHEN _student_user IS NOT NULL THEN ARRAY[_student_user] ELSE ARRAY[]::uuid[] END
  ));

  IF TG_OP = 'INSERT' THEN
    PERFORM public._notify_users(_recipients, 'maintenance', 'maint_opened',
      'Maintenance request: ' || COALESCE(NEW.title, 'Untitled'),
      'A new ' || NEW.priority || '-priority maintenance request was opened.',
      _link, jsonb_build_object('request_id', NEW.id, 'priority', NEW.priority));
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      _event := 'maint_' || NEW.status;
      PERFORM public._notify_users(_recipients, 'maintenance', _event,
        'Maintenance ' || replace(NEW.status::text,'_',' ') || ': ' || COALESCE(NEW.title, 'Untitled'),
        CASE WHEN NEW.status::text = 'completed'
             THEN 'The service provider marked this job as completed'
                  || CASE WHEN NEW.completed_by_name IS NOT NULL THEN ' (' || NEW.completed_by_name || ')' ELSE '' END || '.'
             ELSE 'Status changed from ' || OLD.status || ' to ' || NEW.status || '.'
        END,
        _link, jsonb_build_object('request_id', NEW.id, 'status', NEW.status));
    END IF;
    IF NEW.assigned_provider_id IS DISTINCT FROM OLD.assigned_provider_id AND NEW.assigned_provider_id IS NOT NULL THEN
      SELECT name INTO _provider_name FROM public.service_providers WHERE id = NEW.assigned_provider_id;
      PERFORM public._notify_users(_recipients, 'maintenance', 'maint_assigned',
        'Assigned to ' || COALESCE(_provider_name, 'provider') || ': ' || COALESCE(NEW.title, 'Untitled'),
        'Maintenance request was assigned to ' || COALESCE(_provider_name, 'a service provider') || '.',
        _link, jsonb_build_object('request_id', NEW.id, 'provider_id', NEW.assigned_provider_id));
    END IF;
  END IF;
  RETURN NEW;
END $$;
