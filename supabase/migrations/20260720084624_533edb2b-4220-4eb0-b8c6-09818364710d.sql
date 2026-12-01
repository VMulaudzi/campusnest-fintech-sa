CREATE OR REPLACE FUNCTION public.tg_application_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    _event := 'app_' || NEW.status::text;
    _title := 'Application ' || replace(NEW.status::text,'_',' ') || ': ' || COALESCE(_student, 'Student');
    PERFORM public._notify_users(_recipients, 'application', _event,
      _title,
      'Status changed from ' || OLD.status::text || ' to ' || NEW.status::text || '.',
      _link, jsonb_build_object('application_id', NEW.id, 'status', NEW.status));
  END IF;
  RETURN NEW;
END $function$;