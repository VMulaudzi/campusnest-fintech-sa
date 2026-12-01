
CREATE OR REPLACE FUNCTION public.tg_maintenance_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _recipients uuid[];
  _admins uuid[];
  _link text;
  _event text;
  _provider_name text;
BEGIN
  _link := '/admin/maintenance?focus=' || NEW.id::text;

  SELECT array_agg(user_id) INTO _admins FROM public.user_roles WHERE role = 'super_admin';
  _recipients := ARRAY(SELECT DISTINCT unnest(COALESCE(_admins, ARRAY[]::uuid[])));

  IF TG_OP = 'INSERT' THEN
    PERFORM public._notify_users(_recipients, 'maintenance', 'maint_opened',
      'Maintenance request: ' || COALESCE(NEW.title, 'Untitled'),
      'A new ' || NEW.priority || '-priority maintenance request was opened.',
      _link, jsonb_build_object('request_id', NEW.id, 'priority', NEW.priority));
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      _event := 'maint_' || NEW.status;
      PERFORM public._notify_users(_recipients, 'maintenance', _event,
        'Maintenance ' || replace(NEW.status,'_',' ') || ': ' || COALESCE(NEW.title, 'Untitled'),
        'Status changed from ' || OLD.status || ' to ' || NEW.status || '.',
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
END $function$;
