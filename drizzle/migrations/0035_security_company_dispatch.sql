-- U-Alert: send each emergency alert to the residence's chosen security company.

CREATE TABLE public.security_companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  psira_number text,
  control_room_phone text,
  email text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.security_companies TO authenticated;
GRANT ALL ON public.security_companies TO service_role;
ALTER TABLE public.security_companies ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER security_companies_updated BEFORE UPDATE ON public.security_companies
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.security_company_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.security_companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  full_name text,
  email text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id)
);
CREATE INDEX security_company_members_user_idx ON public.security_company_members(user_id);
GRANT SELECT, DELETE ON public.security_company_members TO authenticated;
GRANT ALL ON public.security_company_members TO service_role;
ALTER TABLE public.security_company_members ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_security_company_member(_company_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _company_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM security_company_members m JOIN security_companies c ON c.id = m.company_id
    WHERE m.company_id = _company_id AND m.user_id = auth.uid() AND c.status = 'active')
$$;
REVOKE ALL ON FUNCTION public.is_security_company_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_security_company_member(uuid) TO authenticated, service_role;

CREATE POLICY "staff members and landlords view security companies" ON public.security_companies
  FOR SELECT TO authenticated
  USING (public.is_portfolio_admin() OR public.is_security_company_member(id)
         OR (status = 'active' AND (public.has_role(auth.uid(), 'accommodation_provider')
             OR EXISTS (SELECT 1 FROM public.provider_team_members m WHERE m.member_user_id = auth.uid() AND m.status = 'active'))));
CREATE POLICY "Grow-Link staff add security companies" ON public.security_companies
  FOR INSERT TO authenticated WITH CHECK (public.is_portfolio_admin());
CREATE POLICY "Grow-Link staff edit security companies" ON public.security_companies
  FOR UPDATE TO authenticated USING (public.is_portfolio_admin()) WITH CHECK (public.is_portfolio_admin());

CREATE POLICY "own membership or Grow-Link staff" ON public.security_company_members
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_portfolio_admin());
CREATE POLICY "Grow-Link staff remove security logins" ON public.security_company_members
  FOR DELETE TO authenticated USING (public.is_portfolio_admin());

ALTER TABLE public.accommodations
  ADD COLUMN IF NOT EXISTS security_company_id uuid REFERENCES public.security_companies(id) ON DELETE SET NULL;

ALTER TABLE public.security_alerts
  ADD COLUMN security_company_id uuid REFERENCES public.security_companies(id) ON DELETE SET NULL,
  ADD COLUMN company_status text NOT NULL DEFAULT 'none' CHECK (company_status IN ('none','notified','accepted','on_scene','closed')),
  ADD COLUMN company_notified_count integer NOT NULL DEFAULT 0,
  ADD COLUMN company_notified_at timestamptz,
  ADD COLUMN company_accepted_at timestamptz,
  ADD COLUMN company_responder_name text,
  ADD COLUMN company_eta_minutes integer,
  ADD COLUMN company_on_scene_at timestamptz;
CREATE INDEX security_alerts_company_idx ON public.security_alerts(security_company_id, created_at DESC);

-- What happened to each alert, step by step. Written only by the alert functions.
CREATE TABLE public.security_alert_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id uuid NOT NULL REFERENCES public.security_alerts(id) ON DELETE CASCADE,
  actor text NOT NULL CHECK (actor IN ('student','residence','grow_link','security_company','system')),
  event text NOT NULL,
  detail text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX security_alert_events_alert_idx ON public.security_alert_events(alert_id, created_at);
GRANT SELECT ON public.security_alert_events TO authenticated;
GRANT ALL ON public.security_alert_events TO service_role;
ALTER TABLE public.security_alert_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_view_security_alert(_alert_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM security_alerts a WHERE a.id = _alert_id AND (
    a.user_id = auth.uid() OR public.owns_accommodation(a.accommodation_id) OR public.is_portfolio_admin()
    OR public.staff_sees_accommodation(a.accommodation_id) OR public.is_security_company_member(a.security_company_id)))
$$;
REVOKE ALL ON FUNCTION public.can_view_security_alert(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_security_alert(uuid) TO authenticated, service_role;

CREATE POLICY "people on the alert view its timeline" ON public.security_alert_events
  FOR SELECT TO authenticated USING (public.can_view_security_alert(alert_id));

CREATE OR REPLACE FUNCTION public._log_security_alert_event(_alert_id uuid, _actor text, _event text, _detail text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO security_alert_events (alert_id, actor, event, detail) VALUES (_alert_id, _actor, _event, _detail)
$$;
REVOKE ALL ON FUNCTION public._log_security_alert_event(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._log_security_alert_event(uuid, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.security_company_member_ids(_company_id uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT m.user_id), '{}') FROM security_company_members m
  JOIN security_companies c ON c.id = m.company_id WHERE m.company_id = _company_id AND c.status = 'active'
$$;
REVOKE ALL ON FUNCTION public.security_company_member_ids(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.security_company_member_ids(uuid) TO service_role;

-- Residence team chooses its security company (or none).
CREATE OR REPLACE FUNCTION public.set_residence_security_company(_accommodation_id uuid, _company_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.owns_accommodation(_accommodation_id) OR public.is_portfolio_admin()) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _company_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM security_companies WHERE id = _company_id AND status = 'active') THEN
    RAISE EXCEPTION 'Choose an active security company';
  END IF;
  UPDATE accommodations SET security_company_id = _company_id WHERE id = _accommodation_id;
END $$;
REVOKE ALL ON FUNCTION public.set_residence_security_company(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_residence_security_company(uuid, uuid) TO authenticated;

-- Student's residences with numbers to call and their security company.
DROP FUNCTION IF EXISTS public.my_security_contacts();
CREATE FUNCTION public.my_security_contacts()
RETURNS TABLE(accommodation_id uuid, residence_name text, room_number text, security_phone text, contact_phone text,
              security_company_name text, security_company_phone text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT ON (r.accommodation_id) r.accommodation_id, a.name, r.room_number, a.security_phone, a.contact_phone,
         sc.name, sc.control_room_phone
  FROM allocations al JOIN rooms r ON r.id = al.room_id JOIN accommodations a ON a.id = r.accommodation_id
  LEFT JOIN security_companies sc ON sc.id = a.security_company_id AND sc.status = 'active'
  WHERE al.student_id = public.current_student_id() AND al.status IN ('pending','active')
  ORDER BY r.accommodation_id, (al.status = 'active') DESC, al.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.my_security_contacts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_security_contacts() TO authenticated;

-- Student presses the emergency button.
CREATE OR REPLACE FUNCTION public.raise_security_alert(
  _alert_type text DEFAULT 'security', _message text DEFAULT NULL,
  _latitude numeric DEFAULT NULL, _longitude numeric DEFAULT NULL, _accuracy_m numeric DEFAULT NULL,
  _accommodation_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _sid uuid := public.current_student_id(); _acc uuid; _room uuid; _room_no text; _res text;
        _name text; _existing uuid; _id uuid; _type text := lower(coalesce(_alert_type, 'security'));
        _msg text := nullif(left(trim(coalesce(_message, '')), 500), ''); _label text;
        _co uuid; _co_name text; _members uuid[]; _team uuid[];
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please sign in first'; END IF;
  IF _type NOT IN ('security','medical','fire','other') THEN RAISE EXCEPTION 'Unknown alert type'; END IF;
  IF _sid IS NULL THEN RAISE EXCEPTION 'Only students living in a residence can send an emergency alert'; END IF;
  SELECT r.accommodation_id, r.id, r.room_number INTO _acc, _room, _room_no
  FROM allocations al JOIN rooms r ON r.id = al.room_id
  WHERE al.student_id = _sid AND al.status IN ('pending','active')
    AND (_accommodation_id IS NULL OR r.accommodation_id = _accommodation_id)
  ORDER BY (al.status = 'active') DESC, al.created_at DESC LIMIT 1;
  IF _acc IS NULL THEN RAISE EXCEPTION 'You are not placed in a residence yet — call 112 or 10111 in an emergency'; END IF;

  -- A second press within 2 minutes updates the same alert instead of flooding staff.
  SELECT id INTO _existing FROM security_alerts
  WHERE user_id = auth.uid() AND accommodation_id = _acc AND status IN ('open','acknowledged')
    AND created_at > now() - interval '2 minutes' ORDER BY created_at DESC LIMIT 1;
  IF _existing IS NOT NULL THEN
    UPDATE security_alerts SET message = coalesce(_msg, message),
      latitude = coalesce(_latitude, latitude), longitude = coalesce(_longitude, longitude),
      location_accuracy_m = coalesce(_accuracy_m, location_accuracy_m)
    WHERE id = _existing;
    PERFORM _log_security_alert_event(_existing, 'student', 'pressed_again', coalesce('Pressed again: ' || _msg, 'Pressed the button again'));
    RETURN _existing;
  END IF;

  SELECT a.name, sc.id, sc.name INTO _res, _co, _co_name
  FROM accommodations a LEFT JOIN security_companies sc ON sc.id = a.security_company_id AND sc.status = 'active'
  WHERE a.id = _acc;
  _members := CASE WHEN _co IS NULL THEN '{}'::uuid[] ELSE public.security_company_member_ids(_co) END;

  INSERT INTO security_alerts (accommodation_id, room_id, student_id, user_id, alert_type, message, latitude, longitude,
    location_accuracy_m, security_company_id, company_status, company_notified_count, company_notified_at)
  VALUES (_acc, _room, _sid, auth.uid(), _type, _msg, _latitude, _longitude, _accuracy_m, _co,
    CASE WHEN cardinality(_members) > 0 THEN 'notified' ELSE 'none' END, cardinality(_members),
    CASE WHEN cardinality(_members) > 0 THEN now() END)
  RETURNING id INTO _id;

  SELECT trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')) INTO _name FROM students WHERE id = _sid;
  _label := CASE _type WHEN 'medical' THEN 'MEDICAL' WHEN 'fire' THEN 'FIRE' WHEN 'other' THEN 'EMERGENCY' ELSE 'SECURITY' END;
  PERFORM _log_security_alert_event(_id, 'student', 'raised', 'Emergency button pressed' || coalesce(': ' || _msg, ''));

  _team := public.security_alert_recipient_ids(_acc);
  PERFORM _notify_emergency(_team, 'security_alert_raised',
    _label || ' ALERT — ' || coalesce(_res, 'residence') || coalesce(', room ' || _room_no, ''),
    coalesce(nullif(_name, ''), 'A student') || ' pressed the emergency button' || coalesce(': ' || _msg, '.'),
    '/admin/emergency-alerts?b=' || _acc,
    jsonb_build_object('alert_id', _id, 'accommodation_id', _acc, 'alert_type', _type));
  PERFORM _log_security_alert_event(_id, 'system', 'team_notified',
    'Residence team and Grow-Link staff alerted (' || cardinality(_team) || ' people)');

  IF cardinality(_members) > 0 THEN
    -- Security companies get the room and location, never the student's name.
    PERFORM _notify_emergency(_members, 'security_alert_dispatch',
      _label || ' ALERT — ' || coalesce(_res, 'residence') || coalesce(', room ' || _room_no, ''),
      'A student pressed the U-Alert emergency button' || coalesce(': ' || _msg, '.') || ' Open the control room to accept.',
      '/security-portal', jsonb_build_object('alert_id', _id, 'accommodation_id', _acc, 'alert_type', _type));
    PERFORM _log_security_alert_event(_id, 'system', 'company_notified',
      _co_name || ' control room alerted (' || cardinality(_members) || ' login' || CASE WHEN cardinality(_members) = 1 THEN '' ELSE 's' END || ')');
  ELSIF _co IS NOT NULL THEN
    PERFORM _log_security_alert_event(_id, 'system', 'company_not_reached',
      _co_name || ' has no control-room login on Grow-Link, so it was not alerted');
  ELSE
    PERFORM _log_security_alert_event(_id, 'system', 'no_company', 'This residence has not chosen a security company on Grow-Link');
  END IF;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.raise_security_alert(text, text, numeric, numeric, numeric, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.raise_security_alert(text, text, numeric, numeric, numeric, uuid) TO authenticated;

-- Student says they are safe now.
CREATE OR REPLACE FUNCTION public.cancel_security_alert(_alert_id uuid, _note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a security_alerts; _n text := coalesce(nullif(left(trim(coalesce(_note, '')), 500), ''), 'Student marked themselves safe');
BEGIN
  SELECT * INTO _a FROM security_alerts WHERE id = _alert_id;
  IF _a.id IS NULL OR _a.user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Alert not found'; END IF;
  IF _a.status NOT IN ('open','acknowledged') THEN RETURN; END IF;
  UPDATE security_alerts SET status = 'cancelled', resolved_by = auth.uid(), resolved_at = now(), resolution_note = _n,
    company_status = CASE WHEN company_status = 'none' THEN 'none' ELSE 'closed' END
  WHERE id = _alert_id;
  PERFORM _log_security_alert_event(_a.id, 'student', 'cancelled', _n);
  PERFORM _notify_emergency(public.security_alert_recipient_ids(_a.accommodation_id), 'security_alert_cancelled',
    'Student is safe — alert cancelled', _n, '/admin/emergency-alerts?b=' || _a.accommodation_id, jsonb_build_object('alert_id', _a.id));
  IF _a.company_status <> 'none' THEN
    PERFORM _notify_emergency(public.security_company_member_ids(_a.security_company_id), 'security_alert_cancelled',
      'Stand down — the student is safe', _n, '/security-portal', jsonb_build_object('alert_id', _a.id));
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.cancel_security_alert(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_security_alert(uuid, text) TO authenticated;

-- Residence team / Grow-Link staff respond.
CREATE OR REPLACE FUNCTION public.respond_security_alert(_alert_id uuid, _status text, _note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a security_alerts; _who text; _n text := nullif(left(trim(coalesce(_note, '')), 500), '');
        _actor text := CASE WHEN public.owns_accommodation((SELECT accommodation_id FROM security_alerts WHERE id = _alert_id)) THEN 'residence' ELSE 'grow_link' END;
BEGIN
  SELECT * INTO _a FROM security_alerts WHERE id = _alert_id;
  IF _a.id IS NULL OR NOT (public.owns_accommodation(_a.accommodation_id) OR public.is_portfolio_admin()) THEN
    RAISE EXCEPTION 'Alert not found';
  END IF;
  IF _status NOT IN ('acknowledged','resolved','false_alarm') THEN RAISE EXCEPTION 'Unknown status'; END IF;
  IF _a.status NOT IN ('open','acknowledged') THEN RAISE EXCEPTION 'This alert is already closed'; END IF;
  IF _status = 'acknowledged' AND _a.status <> 'open' THEN RAISE EXCEPTION 'Already acknowledged'; END IF;
  IF _status IN ('resolved','false_alarm') AND _n IS NULL THEN RAISE EXCEPTION 'Please say what happened before closing the alert'; END IF;
  SELECT coalesce(nullif(trim(full_name), ''), email, 'Residence team') INTO _who FROM profiles WHERE id = auth.uid();
  _who := coalesce(_who, 'Residence team');
  IF _status = 'acknowledged' THEN
    UPDATE security_alerts SET status = 'acknowledged', acknowledged_by = auth.uid(),
      acknowledged_by_name = _who, acknowledged_at = now() WHERE id = _alert_id;
    PERFORM _log_security_alert_event(_a.id, _actor, 'acknowledged', _who || ' is responding' || coalesce(': ' || _n, ''));
    PERFORM _notify_emergency(ARRAY[_a.user_id], 'security_alert_acknowledged',
      'Help is on the way', _who || ' has seen your alert' || coalesce(': ' || _n, '.'),
      '/portal/safety', jsonb_build_object('alert_id', _a.id));
  ELSE
    UPDATE security_alerts SET status = _status, resolved_by = auth.uid(), resolved_at = now(), resolution_note = _n,
      acknowledged_by = coalesce(acknowledged_by, auth.uid()), acknowledged_by_name = coalesce(acknowledged_by_name, _who),
      acknowledged_at = coalesce(acknowledged_at, now()),
      company_status = CASE WHEN company_status = 'none' THEN 'none' ELSE 'closed' END WHERE id = _alert_id;
    PERFORM _log_security_alert_event(_a.id, _actor, _status, _who || ': ' || _n);
    PERFORM _notify_emergency(ARRAY[_a.user_id], 'security_alert_resolved',
      'Your emergency alert is closed', _n, '/portal/safety', jsonb_build_object('alert_id', _a.id));
    IF _a.company_status <> 'none' THEN
      PERFORM _notify_emergency(public.security_company_member_ids(_a.security_company_id), 'security_alert_closed',
        'Alert closed by the residence', _n, '/security-portal', jsonb_build_object('alert_id', _a.id));
    END IF;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.respond_security_alert(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_security_alert(uuid, text, text) TO authenticated;

-- The residence's security company responds: accept (responder + ETA), arrive, close.
CREATE OR REPLACE FUNCTION public.security_company_respond(_alert_id uuid, _action text,
  _responder_name text DEFAULT NULL, _eta_minutes integer DEFAULT NULL, _note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a security_alerts; _co text; _resp text := nullif(left(trim(coalesce(_responder_name, '')), 80), '');
        _n text := nullif(left(trim(coalesce(_note, '')), 500), ''); _team uuid[]; _msg text;
BEGIN
  SELECT * INTO _a FROM security_alerts WHERE id = _alert_id;
  IF _a.id IS NULL OR NOT public.is_security_company_member(_a.security_company_id) OR _a.company_status = 'none' THEN
    RAISE EXCEPTION 'Alert not found';
  END IF;
  IF _a.status NOT IN ('open','acknowledged') OR _a.company_status = 'closed' THEN RAISE EXCEPTION 'This alert is already closed'; END IF;
  SELECT name INTO _co FROM security_companies WHERE id = _a.security_company_id;
  _team := public.security_alert_recipient_ids(_a.accommodation_id);

  IF _action = 'accept' THEN
    IF _a.company_status <> 'notified' THEN RAISE EXCEPTION 'Already accepted'; END IF;
    IF _resp IS NULL OR length(_resp) < 2 THEN RAISE EXCEPTION 'Enter the name of the officer or vehicle responding'; END IF;
    IF _eta_minutes IS NULL OR _eta_minutes < 1 OR _eta_minutes > 180 THEN RAISE EXCEPTION 'Enter how many minutes until they arrive (1–180)'; END IF;
    UPDATE security_alerts SET company_status = 'accepted', company_accepted_at = now(),
      company_responder_name = _resp, company_eta_minutes = _eta_minutes,
      status = 'acknowledged',
      acknowledged_by = coalesce(acknowledged_by, auth.uid()),
      acknowledged_by_name = coalesce(acknowledged_by_name, _co),
      acknowledged_at = coalesce(acknowledged_at, now())
    WHERE id = _alert_id;
    _msg := _co || ' accepted: ' || _resp || ' is on the way, about ' || _eta_minutes || ' min';
    PERFORM _log_security_alert_event(_a.id, 'security_company', 'company_accepted', _msg);
    PERFORM _notify_emergency(ARRAY[_a.user_id], 'security_alert_company_accepted', 'Security is on the way', _msg || '.',
      '/portal/safety', jsonb_build_object('alert_id', _a.id));
    PERFORM _notify_emergency(_team, 'security_alert_company_accepted', 'Security company responding', _msg || '.',
      '/admin/emergency-alerts?b=' || _a.accommodation_id, jsonb_build_object('alert_id', _a.id));
  ELSIF _action = 'on_scene' THEN
    IF _a.company_status <> 'accepted' THEN RAISE EXCEPTION 'Accept the alert first'; END IF;
    UPDATE security_alerts SET company_status = 'on_scene', company_on_scene_at = now() WHERE id = _alert_id;
    _msg := coalesce(_a.company_responder_name, _co) || ' from ' || _co || ' has arrived at the residence';
    PERFORM _log_security_alert_event(_a.id, 'security_company', 'company_on_scene', _msg || coalesce(': ' || _n, ''));
    PERFORM _notify_emergency(ARRAY[_a.user_id], 'security_alert_company_on_scene', 'Security has arrived', _msg || '.',
      '/portal/safety', jsonb_build_object('alert_id', _a.id));
    PERFORM _notify_emergency(_team, 'security_alert_company_on_scene', 'Security on scene', _msg || '.',
      '/admin/emergency-alerts?b=' || _a.accommodation_id, jsonb_build_object('alert_id', _a.id));
  ELSIF _action IN ('resolved','false_alarm') THEN
    IF _a.company_status NOT IN ('accepted','on_scene') THEN RAISE EXCEPTION 'Accept the alert first'; END IF;
    IF _n IS NULL THEN RAISE EXCEPTION 'Please say what happened before closing the alert'; END IF;
    UPDATE security_alerts SET status = _action, company_status = 'closed', resolved_by = auth.uid(), resolved_at = now(),
      resolution_note = _co || ': ' || _n WHERE id = _alert_id;
    PERFORM _log_security_alert_event(_a.id, 'security_company', _action, _co || ': ' || _n);
    PERFORM _notify_emergency(ARRAY[_a.user_id], 'security_alert_resolved', 'Your emergency alert is closed', _co || ': ' || _n,
      '/portal/safety', jsonb_build_object('alert_id', _a.id));
    PERFORM _notify_emergency(_team, 'security_alert_resolved', 'Security company closed the alert', _co || ': ' || _n,
      '/admin/emergency-alerts?b=' || _a.accommodation_id, jsonb_build_object('alert_id', _a.id));
  ELSE
    RAISE EXCEPTION 'Unknown action';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.security_company_respond(uuid, text, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.security_company_respond(uuid, text, text, integer, text) TO authenticated;

-- Control-room view: only alerts sent to the caller's company, with room and location but no student identity.
CREATE OR REPLACE FUNCTION public.security_company_alerts()
RETURNS TABLE(id uuid, created_at timestamptz, alert_type text, message text, status text, company_status text,
  company_id uuid, company_name text, residence_name text, residence_address text, room_number text,
  latitude numeric, longitude numeric, location_accuracy_m numeric, residence_phone text, security_desk_phone text,
  company_accepted_at timestamptz, company_responder_name text, company_eta_minutes integer,
  company_on_scene_at timestamptz, resolved_at timestamptz, resolution_note text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s.created_at, s.alert_type, s.message, s.status, s.company_status, sc.id, sc.name, a.name, a.address,
    r.room_number, s.latitude, s.longitude, s.location_accuracy_m, a.contact_phone, a.security_phone,
    s.company_accepted_at, s.company_responder_name, s.company_eta_minutes, s.company_on_scene_at, s.resolved_at, s.resolution_note
  FROM security_alerts s
  JOIN security_companies sc ON sc.id = s.security_company_id
  JOIN accommodations a ON a.id = s.accommodation_id
  LEFT JOIN rooms r ON r.id = s.room_id
  WHERE s.company_status <> 'none' AND public.is_security_company_member(s.security_company_id)
    AND s.created_at > now() - interval '60 days'
  ORDER BY s.created_at DESC LIMIT 200
$$;
REVOKE ALL ON FUNCTION public.security_company_alerts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.security_company_alerts() TO authenticated;