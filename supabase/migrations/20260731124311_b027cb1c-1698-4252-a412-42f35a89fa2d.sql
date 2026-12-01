CREATE OR REPLACE FUNCTION public._student_user_id(_student_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    (SELECT s.user_id FROM public.students s WHERE s.id = _student_id),
    (SELECT u.id FROM public.students s JOIN auth.users u ON lower(u.email) = lower(s.email)
      WHERE s.id = _student_id LIMIT 1)
  )
$$;

REVOKE ALL ON FUNCTION public._student_user_id(uuid) FROM PUBLIC, anon, authenticated;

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
  _student_user uuid;
  _res text;
BEGIN
  _link := '/admin/applications?focus=' || NEW.id::text;
  SELECT (COALESCE(first_name,'') || ' ' || COALESCE(last_name,'Student')) INTO _student
    FROM public.students WHERE id = NEW.student_id;

  SELECT array_agg(user_id) INTO _admins FROM public.user_roles WHERE role = 'super_admin';
  _recipients := ARRAY(SELECT DISTINCT unnest(COALESCE(_admins, ARRAY[]::uuid[])));
  _student_user := public._student_user_id(NEW.student_id);

  IF TG_OP = 'INSERT' THEN
    PERFORM public._notify_users(_recipients, 'application', 'app_submitted',
      'New application: ' || COALESCE(_student, 'Student'),
      'A new accommodation application was submitted for ' || NEW.academic_year || '.',
      _link, jsonb_build_object('application_id', NEW.id));

    IF _student_user IS NOT NULL THEN
      PERFORM public._notify_users(ARRAY[_student_user], 'application', 'my_app_submitted',
        'Application submitted',
        'We received your ' || NEW.academic_year || ' accommodation application. We will let you know as soon as it is reviewed.',
        '/portal/housing', jsonb_build_object('application_id', NEW.id, 'status', NEW.status));
    END IF;

  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    _event := 'app_' || NEW.status::text;
    _title := 'Application ' || replace(NEW.status::text,'_',' ') || ': ' || COALESCE(_student, 'Student');
    PERFORM public._notify_users(_recipients, 'application', _event,
      _title,
      'Status changed from ' || OLD.status::text || ' to ' || NEW.status::text || '.',
      _link, jsonb_build_object('application_id', NEW.id, 'status', NEW.status));

    IF _student_user IS NOT NULL THEN
      SELECT a.name INTO _res FROM public.accommodations a WHERE a.id = NEW.accommodation_id;
      PERFORM public._notify_users(
        ARRAY[_student_user], 'application', 'my_app_' || NEW.status::text,
        CASE NEW.status::text
          WHEN 'under_review'   THEN 'Your application is under review'
          WHEN 'approved'       THEN 'Your application was approved'
          WHEN 'waitlisted'     THEN 'You are on the waiting list'
          WHEN 'rejected'       THEN 'Your application was not successful'
          WHEN 'withdrawn'      THEN 'Your application was withdrawn'
          WHEN 'room_allocated' THEN 'A room has been allocated to you'
          ELSE 'Application update'
        END,
        CASE NEW.status::text
          WHEN 'approved' THEN 'Great news — your ' || NEW.academic_year || ' application' ||
            COALESCE(' for ' || _res, '') || ' was approved. Room allocation follows next.'
          WHEN 'room_allocated' THEN 'Your room' || COALESCE(' at ' || _res, '') ||
            ' has been allocated. Open your portal for the lease and intake details.'
          WHEN 'rejected' THEN 'Your ' || NEW.academic_year || ' application was not successful.' ||
            COALESCE(' Reason: ' || NEW.reason_detail, '')
          ELSE 'Your ' || NEW.academic_year || ' application status changed to ' ||
            replace(NEW.status::text,'_',' ') || '.'
        END,
        '/portal/housing',
        jsonb_build_object('application_id', NEW.id, 'status', NEW.status)
      );
    END IF;
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.tg_allocation_notify()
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
  _student_user uuid;
  _room text;
  _res text;
  _where text;
BEGIN
  _link := '/admin/allocations?focus=' || NEW.id::text;

  SELECT array_agg(user_id) INTO _admins FROM public.user_roles WHERE role = 'super_admin';
  _recipients := ARRAY(SELECT DISTINCT unnest(COALESCE(_admins, ARRAY[]::uuid[])));
  _student_user := public._student_user_id(NEW.student_id);

  SELECT r.room_number, a.name INTO _room, _res
  FROM public.rooms r LEFT JOIN public.accommodations a ON a.id = r.accommodation_id
  WHERE r.id = NEW.room_id;

  _where := COALESCE(_res, 'your residence') || ', room ' || COALESCE(_room, '?') ||
            COALESCE('-' || NEW.bed_label, '');

  IF TG_OP = 'INSERT' THEN
    PERFORM public._notify_users(_recipients, 'allocation', 'alloc_created',
      'New allocation created',
      'A student was allocated to a room.',
      _link, jsonb_build_object('allocation_id', NEW.id));

    IF _student_user IS NOT NULL THEN
      PERFORM public._notify_users(ARRAY[_student_user], 'allocation', 'my_alloc_created',
        'Room allocated: ' || _where,
        'You have been allocated ' || _where || ' from ' || NEW.lease_start::text ||
        ' to ' || NEW.lease_end::text || '. Open your portal to view the lease and intake checklist.',
        '/portal/housing', jsonb_build_object('allocation_id', NEW.id, 'status', NEW.status));
    END IF;

  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    _event := 'alloc_' || NEW.status;
    PERFORM public._notify_users(_recipients, 'allocation', _event,
      'Allocation ' || replace(NEW.status,'_',' '),
      'Allocation status changed from ' || OLD.status || ' to ' || NEW.status || '.',
      _link, jsonb_build_object('allocation_id', NEW.id, 'status', NEW.status));

    IF _student_user IS NOT NULL THEN
      PERFORM public._notify_users(ARRAY[_student_user], 'allocation', 'my_alloc_' || NEW.status,
        CASE NEW.status
          WHEN 'active'    THEN 'Your room is now active'
          WHEN 'ended'     THEN 'Your lease has ended'
          WHEN 'cancelled' THEN 'Your room allocation was cancelled'
          ELSE 'Room allocation update'
        END,
        _where || ' — status changed to ' || replace(NEW.status,'_',' ') || '.',
        '/portal/housing', jsonb_build_object('allocation_id', NEW.id, 'status', NEW.status));
    END IF;
  END IF;
  RETURN NEW;
END $function$;