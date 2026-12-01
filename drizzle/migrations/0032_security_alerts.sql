-- Student emergency / security alert button.
ALTER TABLE public.accommodations ADD COLUMN IF NOT EXISTS security_phone text;

CREATE TABLE public.security_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  room_id uuid REFERENCES public.rooms(id) ON DELETE SET NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  user_id uuid NOT NULL,
  alert_type text NOT NULL DEFAULT 'security' CHECK (alert_type IN ('security','medical','fire','other')),
  message text,
  latitude numeric,
  longitude numeric,
  location_accuracy_m numeric,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','acknowledged','resolved','false_alarm','cancelled')),
  acknowledged_by uuid,
  acknowledged_by_name text,
  acknowledged_at timestamptz,
  resolved_by uuid,
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX security_alerts_acc_idx ON public.security_alerts(accommodation_id, created_at DESC);
CREATE INDEX security_alerts_user_idx ON public.security_alerts(user_id, created_at DESC);
CREATE INDEX security_alerts_open_idx ON public.security_alerts(status) WHERE status IN ('open','acknowledged');
GRANT SELECT ON public.security_alerts TO authenticated;
GRANT ALL ON public.security_alerts TO service_role;
ALTER TABLE public.security_alerts ENABLE ROW LEVEL SECURITY;
-- Reads only; every write goes through the functions below.
CREATE POLICY "sender residence managers and staff view security alerts" ON public.security_alerts
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.owns_accommodation(accommodation_id)
         OR public.is_portfolio_admin() OR public.staff_sees_accommodation(accommodation_id));
CREATE TRIGGER security_alerts_updated BEFORE UPDATE ON public.security_alerts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Who is told: residence owner + operations team, plus Grow-Link super admins and managers.
CREATE OR REPLACE FUNCTION public.security_alert_recipient_ids(_accommodation_id uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT uid) FILTER (WHERE uid IS NOT NULL), '{}') FROM (
    SELECT unnest(public.residence_manager_user_ids(_accommodation_id)) uid
    UNION
    SELECT ur.user_id FROM user_roles ur WHERE ur.role::text IN ('super_admin','manager')
  ) x
$$;
REVOKE ALL ON FUNCTION public.security_alert_recipient_ids(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.security_alert_recipient_ids(uuid) TO service_role;

-- Emergency notifications always send (they ignore notification preferences).
CREATE OR REPLACE FUNCTION public._notify_emergency(_user_ids uuid[], _event_type text, _title text, _body text, _link text, _metadata jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO notifications (user_id, category, event_type, title, body, link, metadata)
  SELECT uid, 'security', _event_type, _title, _body, _link, coalesce(_metadata, '{}'::jsonb)
  FROM unnest(_user_ids) uid WHERE uid IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public._notify_emergency(uuid[], text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._notify_emergency(uuid[], text, text, text, text, jsonb) TO service_role;

-- Residences the signed-in student lives in, with the numbers to call.
CREATE OR REPLACE FUNCTION public.my_security_contacts()
RETURNS TABLE(accommodation_id uuid, residence_name text, room_number text, security_phone text, contact_phone text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT ON (r.accommodation_id) r.accommodation_id, a.name, r.room_number, a.security_phone, a.contact_phone
  FROM allocations al JOIN rooms r ON r.id = al.room_id JOIN accommodations a ON a.id = r.accommodation_id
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
    RETURN _existing;
  END IF;

  INSERT INTO security_alerts (accommodation_id, room_id, student_id, user_id, alert_type, message, latitude, longitude, location_accuracy_m)
  VALUES (_acc, _room, _sid, auth.uid(), _type, _msg, _latitude, _longitude, _accuracy_m) RETURNING id INTO _id;

  SELECT name INTO _res FROM accommodations WHERE id = _acc;
  SELECT trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')) INTO _name FROM students WHERE id = _sid;
  _label := CASE _type WHEN 'medical' THEN 'MEDICAL' WHEN 'fire' THEN 'FIRE' WHEN 'other' THEN 'EMERGENCY' ELSE 'SECURITY' END;
  PERFORM _notify_emergency(public.security_alert_recipient_ids(_acc), 'security_alert_raised',
    _label || ' ALERT — ' || coalesce(_res, 'residence') || coalesce(', room ' || _room_no, ''),
    coalesce(nullif(_name, ''), 'A student') || ' pressed the emergency button' || coalesce(': ' || _msg, '.'),
    '/admin/security-alerts?b=' || _acc,
    jsonb_build_object('alert_id', _id, 'accommodation_id', _acc, 'alert_type', _type));
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.raise_security_alert(text, text, numeric, numeric, numeric, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.raise_security_alert(text, text, numeric, numeric, numeric, uuid) TO authenticated;

-- Student says they are safe now.
CREATE OR REPLACE FUNCTION public.cancel_security_alert(_alert_id uuid, _note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a security_alerts;
BEGIN
  SELECT * INTO _a FROM security_alerts WHERE id = _alert_id;
  IF _a.id IS NULL OR _a.user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Alert not found'; END IF;
  IF _a.status NOT IN ('open','acknowledged') THEN RETURN; END IF;
  UPDATE security_alerts SET status = 'cancelled', resolved_by = auth.uid(), resolved_at = now(),
    resolution_note = coalesce(nullif(left(trim(coalesce(_note, '')), 500), ''), 'Student marked themselves safe')
  WHERE id = _alert_id;
  PERFORM _notify_emergency(public.security_alert_recipient_ids(_a.accommodation_id), 'security_alert_cancelled',
    'Student is safe — alert cancelled', coalesce(nullif(trim(_note), ''), 'The student cancelled their emergency alert.'),
    '/admin/security-alerts?b=' || _a.accommodation_id, jsonb_build_object('alert_id', _a.id));
END $$;
REVOKE ALL ON FUNCTION public.cancel_security_alert(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_security_alert(uuid, text) TO authenticated;

-- Residence team / Grow-Link staff respond.
CREATE OR REPLACE FUNCTION public.respond_security_alert(_alert_id uuid, _status text, _note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a security_alerts; _who text; _n text := nullif(left(trim(coalesce(_note, '')), 500), '');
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
  IF _status = 'acknowledged' THEN
    UPDATE security_alerts SET status = 'acknowledged', acknowledged_by = auth.uid(),
      acknowledged_by_name = coalesce(_who, 'Residence team'), acknowledged_at = now() WHERE id = _alert_id;
    PERFORM _notify_emergency(ARRAY[_a.user_id], 'security_alert_acknowledged',
      'Help is on the way', coalesce(_who, 'Your residence team') || ' has seen your alert' || coalesce(': ' || _n, '.'),
      '/portal/safety', jsonb_build_object('alert_id', _a.id));
  ELSE
    UPDATE security_alerts SET status = _status, resolved_by = auth.uid(), resolved_at = now(), resolution_note = _n,
      acknowledged_by = coalesce(acknowledged_by, auth.uid()), acknowledged_by_name = coalesce(acknowledged_by_name, _who),
      acknowledged_at = coalesce(acknowledged_at, now()) WHERE id = _alert_id;
    PERFORM _notify_emergency(ARRAY[_a.user_id], 'security_alert_resolved',
      'Your emergency alert is closed', _n, '/portal/safety', jsonb_build_object('alert_id', _a.id));
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.respond_security_alert(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_security_alert(uuid, text, text) TO authenticated;

-- Residence team sets the security desk number students see.
CREATE OR REPLACE FUNCTION public.set_residence_security_phone(_accommodation_id uuid, _phone text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.owns_accommodation(_accommodation_id) OR public.is_portfolio_admin()) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  UPDATE accommodations SET security_phone = nullif(left(trim(coalesce(_phone, '')), 30), '') WHERE id = _accommodation_id;
END $$;
REVOKE ALL ON FUNCTION public.set_residence_security_phone(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_residence_security_phone(uuid, text) TO authenticated;