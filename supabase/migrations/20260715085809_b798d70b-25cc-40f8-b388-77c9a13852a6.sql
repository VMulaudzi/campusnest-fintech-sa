
-- Triggers to emit notifications with deep links for applications, allocations, maintenance

-- APPLICATIONS
CREATE OR REPLACE FUNCTION public.tg_application_notify()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _recipients uuid[];
  _admins uuid[];
  _link text;
  _student text;
  _event text;
  _title text;
BEGIN
  _link := '/admin/applications?focus=' || NEW.id::text;
  SELECT (COALESCE(first_name,'') || ' ' || COALESCE(last_name,'Student')) INTO _student
    FROM public.students WHERE id = NEW.student_id;

  SELECT array_agg(user_id) INTO _admins FROM public.user_roles WHERE role = 'super_admin';
  _recipients := ARRAY(SELECT DISTINCT unnest(COALESCE(_admins, ARRAY[]::uuid[])));

  IF TG_OP = 'INSERT' THEN
    PERFORM public._notify_users(_recipients, 'application', 'app_submitted',
      'New application: ' || COALESCE(_student, 'Student'),
      'A new accommodation application was submitted for ' || NEW.academic_year || '.',
      _link, jsonb_build_object('application_id', NEW.id));
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    _event := 'app_' || NEW.status;
    _title := 'Application ' || replace(NEW.status,'_',' ') || ': ' || COALESCE(_student, 'Student');
    PERFORM public._notify_users(_recipients, 'application', _event,
      _title,
      'Status changed from ' || OLD.status || ' to ' || NEW.status || '.',
      _link, jsonb_build_object('application_id', NEW.id, 'status', NEW.status));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS tg_application_notify ON public.applications;
CREATE TRIGGER tg_application_notify
AFTER INSERT OR UPDATE ON public.applications
FOR EACH ROW EXECUTE FUNCTION public.tg_application_notify();

-- ALLOCATIONS
CREATE OR REPLACE FUNCTION public.tg_allocation_notify()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _recipients uuid[];
  _admins uuid[];
  _link text;
  _event text;
BEGIN
  _link := '/admin/allocations?focus=' || NEW.id::text;

  SELECT array_agg(user_id) INTO _admins FROM public.user_roles WHERE role = 'super_admin';
  _recipients := ARRAY(SELECT DISTINCT unnest(COALESCE(_admins, ARRAY[]::uuid[])));

  IF TG_OP = 'INSERT' THEN
    PERFORM public._notify_users(_recipients, 'allocation', 'alloc_created',
      'New allocation created',
      'A student was allocated to a room.',
      _link, jsonb_build_object('allocation_id', NEW.id));
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    _event := 'alloc_' || NEW.status;
    PERFORM public._notify_users(_recipients, 'allocation', _event,
      'Allocation ' || replace(NEW.status,'_',' '),
      'Allocation status changed from ' || OLD.status || ' to ' || NEW.status || '.',
      _link, jsonb_build_object('allocation_id', NEW.id, 'status', NEW.status));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS tg_allocation_notify ON public.allocations;
CREATE TRIGGER tg_allocation_notify
AFTER INSERT OR UPDATE ON public.allocations
FOR EACH ROW EXECUTE FUNCTION public.tg_allocation_notify();

-- MAINTENANCE REQUESTS
CREATE OR REPLACE FUNCTION public.tg_maintenance_notify()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _recipients uuid[];
  _admins uuid[];
  _link text;
  _event text;
BEGIN
  _link := '/admin/maintenance?focus=' || NEW.id::text;

  SELECT array_agg(user_id) INTO _admins FROM public.user_roles WHERE role = 'super_admin';
  _recipients := ARRAY(SELECT DISTINCT unnest(COALESCE(_admins, ARRAY[]::uuid[])));

  IF TG_OP = 'INSERT' THEN
    PERFORM public._notify_users(_recipients, 'maintenance', 'maint_opened',
      'Maintenance request: ' || COALESCE(NEW.title, 'Untitled'),
      'A new ' || NEW.priority || '-priority maintenance request was opened.',
      _link, jsonb_build_object('request_id', NEW.id, 'priority', NEW.priority));
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    _event := 'maint_' || NEW.status;
    PERFORM public._notify_users(_recipients, 'maintenance', _event,
      'Maintenance ' || replace(NEW.status,'_',' ') || ': ' || COALESCE(NEW.title, 'Untitled'),
      'Status changed from ' || OLD.status || ' to ' || NEW.status || '.',
      _link, jsonb_build_object('request_id', NEW.id, 'status', NEW.status));
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS tg_maintenance_notify ON public.maintenance_requests;
CREATE TRIGGER tg_maintenance_notify
AFTER INSERT OR UPDATE ON public.maintenance_requests
FOR EACH ROW EXECUTE FUNCTION public.tg_maintenance_notify();
