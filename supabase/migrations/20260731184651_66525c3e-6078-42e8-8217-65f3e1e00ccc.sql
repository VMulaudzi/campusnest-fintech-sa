CREATE TABLE public.resident_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  student_id uuid REFERENCES public.students(id) ON DELETE CASCADE,
  audience text NOT NULL DEFAULT 'building',
  subject text NOT NULL,
  body text NOT NULL,
  sender_user_id uuid DEFAULT auth.uid(),
  recipient_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.resident_messages TO authenticated;
GRANT ALL ON public.resident_messages TO service_role;

ALTER TABLE public.resident_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "operators manage residence messages"
ON public.resident_messages FOR ALL TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'campus_admin')
  OR public.has_role(auth.uid(), 'manager')
  OR public.owns_accommodation(accommodation_id)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'campus_admin')
  OR public.has_role(auth.uid(), 'manager')
  OR public.owns_accommodation(accommodation_id)
);

CREATE POLICY "students read their residence messages"
ON public.resident_messages FOR SELECT TO authenticated
USING (
  (student_id IS NOT NULL AND student_id = public.current_student_id())
  OR (student_id IS NULL AND public.is_resident_of(accommodation_id, NULL))
);

CREATE TRIGGER resident_messages_updated_at
BEFORE UPDATE ON public.resident_messages
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.tg_resident_message_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _recipients uuid[];
  _acc_name text;
BEGIN
  SELECT name INTO _acc_name FROM public.accommodations WHERE id = NEW.accommodation_id;

  IF NEW.student_id IS NOT NULL THEN
    _recipients := ARRAY(SELECT public._student_user_id(NEW.student_id));
  ELSE
    SELECT array_agg(DISTINCT uid) INTO _recipients
    FROM (
      SELECT public._student_user_id(a.student_id) AS uid
      FROM public.allocations a
      JOIN public.rooms r ON r.id = a.room_id
      WHERE r.accommodation_id = NEW.accommodation_id
        AND a.status IN ('pending','active')
    ) s
    WHERE uid IS NOT NULL;
  END IF;

  _recipients := ARRAY(SELECT DISTINCT unnest(COALESCE(_recipients, ARRAY[]::uuid[])) AS u WHERE u IS NOT NULL);

  IF array_length(_recipients, 1) > 0 THEN
    PERFORM public._notify_users(
      _recipients, 'message', 'residence_message',
      NEW.subject,
      COALESCE(_acc_name, 'Your residence') || ': ' || left(NEW.body, 300),
      '/portal',
      jsonb_build_object('message_id', NEW.id, 'accommodation_id', NEW.accommodation_id)
    );
  END IF;

  UPDATE public.resident_messages
     SET recipient_count = COALESCE(array_length(_recipients, 1), 0)
   WHERE id = NEW.id;

  RETURN NEW;
END $$;

CREATE TRIGGER resident_messages_notify
AFTER INSERT ON public.resident_messages
FOR EACH ROW EXECUTE FUNCTION public.tg_resident_message_notify();

-- Maintenance status auto-report: always reach the reporting student with a portal link.
CREATE OR REPLACE FUNCTION public.tg_maintenance_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _admins uuid[];
  _student_user uuid;
  _link text;
  _student_link text := '/portal/maintenance';
  _event text;
  _provider_name text;
  _body text;
BEGIN
  _link := '/admin/maintenance?focus=' || NEW.id::text;

  SELECT array_agg(user_id) INTO _admins
    FROM public.user_roles
    WHERE role IN ('super_admin'::app_role, 'campus_admin'::app_role);
  _admins := COALESCE(_admins, ARRAY[]::uuid[]);

  IF NEW.student_id IS NOT NULL THEN
    _student_user := public._student_user_id(NEW.student_id);
  END IF;
  IF _student_user IS NULL AND NEW.reporter_contact IS NOT NULL THEN
    SELECT u.id INTO _student_user FROM auth.users u
     WHERE lower(u.email) = lower(NEW.reporter_contact) LIMIT 1;
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM public._notify_users(_admins, 'maintenance', 'maint_opened',
      'Maintenance request: ' || COALESCE(NEW.title, 'Untitled'),
      'A new ' || NEW.priority || '-priority maintenance request was opened.',
      _link, jsonb_build_object('request_id', NEW.id, 'priority', NEW.priority));
    IF _student_user IS NOT NULL THEN
      PERFORM public._notify_users(ARRAY[_student_user], 'maintenance', 'maint_opened',
        'We logged your request: ' || COALESCE(NEW.title, 'Untitled'),
        'Your ' || NEW.priority || '-priority maintenance request was received. We will keep you posted here.',
        _student_link, jsonb_build_object('request_id', NEW.id, 'priority', NEW.priority));
    END IF;

  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      _event := 'maint_' || NEW.status;
      _body := CASE WHEN NEW.status::text = 'completed'
             THEN 'The service provider marked this job as completed'
                  || CASE WHEN NEW.completed_by_name IS NOT NULL THEN ' (' || NEW.completed_by_name || ')' ELSE '' END || '.'
             ELSE 'Status changed from ' || OLD.status || ' to ' || replace(NEW.status::text, '_', ' ') || '.'
        END;
      PERFORM public._notify_users(_admins, 'maintenance', _event,
        'Maintenance ' || replace(NEW.status::text,'_',' ') || ': ' || COALESCE(NEW.title, 'Untitled'),
        _body, _link, jsonb_build_object('request_id', NEW.id, 'status', NEW.status));
      IF _student_user IS NOT NULL THEN
        PERFORM public._notify_users(ARRAY[_student_user], 'maintenance', _event,
          'Update on your request: ' || COALESCE(NEW.title, 'Untitled'),
          _body, _student_link, jsonb_build_object('request_id', NEW.id, 'status', NEW.status));
      END IF;
    END IF;

    IF NEW.assigned_provider_id IS DISTINCT FROM OLD.assigned_provider_id AND NEW.assigned_provider_id IS NOT NULL THEN
      SELECT name INTO _provider_name FROM public.service_providers WHERE id = NEW.assigned_provider_id;
      PERFORM public._notify_users(_admins, 'maintenance', 'maint_assigned',
        'Assigned to ' || COALESCE(_provider_name, 'provider') || ': ' || COALESCE(NEW.title, 'Untitled'),
        'Maintenance request was assigned to ' || COALESCE(_provider_name, 'a service provider') || '.',
        _link, jsonb_build_object('request_id', NEW.id, 'provider_id', NEW.assigned_provider_id));
      IF _student_user IS NOT NULL THEN
        PERFORM public._notify_users(ARRAY[_student_user], 'maintenance', 'maint_assigned',
          'A contractor is on your request: ' || COALESCE(NEW.title, 'Untitled'),
          'Your request was assigned to ' || COALESCE(_provider_name, 'a service provider') || '.',
          _student_link, jsonb_build_object('request_id', NEW.id));
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;