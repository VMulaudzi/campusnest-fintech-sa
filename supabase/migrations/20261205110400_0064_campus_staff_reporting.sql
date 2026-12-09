-- Two staff kinds without any department data: general staff report repairs, maintenance team members work allocated jobs.
ALTER TABLE public.staff_university_assignments DROP CONSTRAINT staff_departments_valid;
ALTER TABLE public.staff_university_assignments ADD CONSTRAINT staff_departments_valid
  CHECK (departments <@ ARRAY['housing','finance','facilities','student_success','maintenance','staff']::text[] AND cardinality(departments) > 0);

ALTER TABLE public.campus_maintenance_issues
  ADD COLUMN IF NOT EXISTS closed_by uuid,
  ADD COLUMN IF NOT EXISTS location_detail text;

CREATE OR REPLACE FUNCTION public.is_campus_team_member(_team_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _team_id IS NOT NULL AND auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.campus_maintenance_teams t WHERE t.id = _team_id AND auth.uid() = ANY (t.member_ids))
$$;
REVOKE EXECUTE ON FUNCTION public.is_campus_team_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_campus_team_member(uuid) TO authenticated;

CREATE POLICY "Staff read own campus buildings to report repairs" ON public.campus_facilities
  FOR SELECT TO authenticated USING (university_id = public.staff_university_id());
CREATE POLICY "Reporters read their own campus requests" ON public.campus_maintenance_issues
  FOR SELECT TO authenticated USING (reported_by = auth.uid());
CREATE POLICY "Maintenance team members read their team jobs" ON public.campus_maintenance_issues
  FOR SELECT TO authenticated USING (public.is_campus_team_member(team_id));
CREATE POLICY "Team members read their own teams" ON public.campus_maintenance_teams
  FOR SELECT TO authenticated USING (auth.uid() = ANY (member_ids));

-- Facilities managers of a university (who receive unrouted requests and close-out feedback).
CREATE OR REPLACE FUNCTION public._campus_facility_managers(_university_id uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(a.user_id), '{}') FROM public.staff_university_assignments a
   WHERE a.university_id = _university_id AND 'facilities' = ANY (a.departments)
     AND (public.has_role(a.user_id, 'university_staff'::app_role) OR public.has_role(a.user_id, 'campus_admin'::app_role))
$$;
REVOKE EXECUTE ON FUNCTION public._campus_facility_managers(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.report_campus_issue(
  _zone_type text, _item_code text, _title text, _description text DEFAULT NULL,
  _facility_id uuid DEFAULT NULL, _location_detail text DEFAULT NULL, _priority text DEFAULT 'medium', _trade text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uni uuid := public.staff_university_id(); _id uuid; _team uuid;
BEGIN
  IF auth.uid() IS NULL OR _uni IS NULL THEN RAISE EXCEPTION 'Only university staff can report campus repairs'; END IF;
  IF COALESCE(trim(_title), '') = '' THEN RAISE EXCEPTION 'Describe the problem'; END IF;
  IF COALESCE(_priority, 'medium') NOT IN ('low','medium','high','urgent') THEN RAISE EXCEPTION 'Unknown priority'; END IF;
  IF _facility_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.campus_facilities f WHERE f.id = _facility_id AND f.university_id = _uni) THEN
    RAISE EXCEPTION 'That building is not on your campus';
  END IF;
  INSERT INTO public.campus_maintenance_issues
    (university_id, facility_id, zone_type, item_code, title, description, priority, status, source, reported_by, trade, location_detail)
  VALUES (_uni, _facility_id, _zone_type, COALESCE(NULLIF(trim(_item_code), ''), 'other'), left(trim(_title), 200),
          NULLIF(trim(_description), ''), COALESCE(_priority, 'medium'), 'open', 'staff_report', auth.uid(), NULLIF(_trade, ''),
          left(NULLIF(trim(_location_detail), ''), 200))
  RETURNING id, team_id INTO _id, _team;
  IF _team IS NULL THEN
    PERFORM public._notify_users(public._campus_facility_managers(_uni), 'maintenance', 'campus_issue_unrouted',
      'Campus repair needs a team: ' || left(trim(_title), 120),
      'A staff member reported a ' || COALESCE(_priority, 'medium') || ' priority problem that no maintenance team is set up for.',
      '/admin/university-portal', jsonb_build_object('campus_issue_id', _id));
  END IF;
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.report_campus_issue(text, text, text, text, uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_campus_issue(text, text, text, text, uuid, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_campus_job(_issue_id uuid, _status text, _note text DEFAULT NULL, _cost numeric DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.campus_maintenance_issues%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.campus_maintenance_issues WHERE id = _issue_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;
  IF NOT (public.is_campus_team_member(r.team_id) OR public.can_manage_university_dept(r.university_id, 'facilities')) THEN
    RAISE EXCEPTION 'Only the maintenance team this request is allocated to can update it';
  END IF;
  IF r.status = 'resolved' THEN RAISE EXCEPTION 'This request is already closed'; END IF;
  IF _status NOT IN ('in_progress','awaiting_parts','resolved') THEN RAISE EXCEPTION 'Unknown status'; END IF;
  IF _status = 'resolved' AND COALESCE(trim(_note), '') = '' THEN RAISE EXCEPTION 'Say what was done before closing the request'; END IF;
  IF _cost IS NOT NULL AND _cost < 0 THEN RAISE EXCEPTION 'Cost cannot be negative'; END IF;
  UPDATE public.campus_maintenance_issues
     SET status = _status,
         response_notes = COALESCE(NULLIF(trim(_note), ''), response_notes),
         cost = COALESCE(_cost, cost),
         closed_by = CASE WHEN _status = 'resolved' THEN auth.uid() ELSE closed_by END
   WHERE id = _issue_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.update_campus_job(uuid, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_campus_job(uuid, text, text, numeric) TO authenticated;

-- Every close-out (from the team, a facilities manager or the console) sends feedback to the reporter and the managers.
CREATE OR REPLACE FUNCTION public.tg_campus_issue_closed_feedback()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _closer text; _note text; _managers uuid[];
BEGIN
  IF NEW.status = 'resolved' AND OLD.status IS DISTINCT FROM 'resolved' THEN
    SELECT COALESCE(NULLIF(p.full_name, ''), p.email) INTO _closer FROM public.profiles p WHERE p.id = COALESCE(NEW.closed_by, auth.uid());
    _note := COALESCE(NULLIF(trim(NEW.response_notes), ''), 'No closing note given.');
    IF NEW.reported_by IS NOT NULL AND NEW.reported_by IS DISTINCT FROM auth.uid() THEN
      PERFORM public._notify_users(ARRAY[NEW.reported_by], 'maintenance', 'campus_issue_closed',
        'Repair completed: ' || NEW.title,
        COALESCE(_closer, COALESCE(NEW.assigned_to, 'Campus maintenance')) || ' closed your request. ' || _note,
        '/campus-repairs', jsonb_build_object('campus_issue_id', NEW.id));
    END IF;
    SELECT COALESCE(array_agg(m), '{}') INTO _managers FROM unnest(public._campus_facility_managers(NEW.university_id)) m
     WHERE m IS DISTINCT FROM auth.uid() AND m IS DISTINCT FROM NEW.reported_by;
    PERFORM public._notify_users(_managers, 'maintenance', 'campus_issue_closed_manager',
      'Campus job closed: ' || NEW.title,
      COALESCE(_closer, 'A team member') || ' closed this ' || NEW.priority || ' priority request'
        || COALESCE(' (' || NEW.assigned_to || ')', '') || '. ' || _note,
      '/admin/university-portal', jsonb_build_object('campus_issue_id', NEW.id));
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_campus_issue_closed_feedback() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_campus_issue_closed_feedback AFTER UPDATE OF status ON public.campus_maintenance_issues
  FOR EACH ROW EXECUTE FUNCTION public.tg_campus_issue_closed_feedback();