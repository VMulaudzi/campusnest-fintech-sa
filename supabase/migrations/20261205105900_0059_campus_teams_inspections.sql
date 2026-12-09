CREATE TABLE public.campus_maintenance_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  name text NOT NULL,
  trade text,
  contact_email text,
  contact_phone text,
  member_ids uuid[] NOT NULL DEFAULT '{}',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campus_maintenance_teams TO authenticated;
GRANT ALL ON public.campus_maintenance_teams TO service_role;
ALTER TABLE public.campus_maintenance_teams ENABLE ROW LEVEL SECURITY;
CREATE POLICY "University staff manage own teams" ON public.campus_maintenance_teams FOR ALL TO authenticated
  USING (public.can_manage_university(university_id)) WITH CHECK (public.can_manage_university(university_id));

CREATE TABLE public.campus_assignment_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.campus_maintenance_teams(id) ON DELETE CASCADE,
  facility_id uuid REFERENCES public.campus_facilities(id) ON DELETE CASCADE,
  zone_type text,
  trade text,
  item_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campus_assignment_rules TO authenticated;
GRANT ALL ON public.campus_assignment_rules TO service_role;
ALTER TABLE public.campus_assignment_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "University staff manage own routing rules" ON public.campus_assignment_rules FOR ALL TO authenticated
  USING (public.can_manage_university(university_id)) WITH CHECK (public.can_manage_university(university_id));

ALTER TABLE public.campus_maintenance_issues ADD COLUMN team_id uuid REFERENCES public.campus_maintenance_teams(id) ON DELETE SET NULL;
ALTER TABLE public.campus_maintenance_issues ADD COLUMN trade text;

-- Most specific matching rule wins: exact issue 8, building 4, area type 2, trade 1.
-- A rule field left empty matches anything; a filled field must match.
CREATE OR REPLACE FUNCTION public.campus_route_team(_university_id uuid, _facility_id uuid, _zone text, _trade text, _item text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.team_id FROM public.campus_assignment_rules r
  JOIN public.campus_maintenance_teams t ON t.id = r.team_id AND t.active
  WHERE r.university_id = _university_id
    AND (r.facility_id IS NULL OR r.facility_id = _facility_id)
    AND (r.zone_type IS NULL OR r.zone_type = _zone)
    AND (r.trade IS NULL OR r.trade = _trade)
    AND (r.item_code IS NULL OR r.item_code = _item)
  ORDER BY (CASE WHEN r.item_code IS NOT NULL THEN 8 ELSE 0 END)
         + (CASE WHEN r.facility_id IS NOT NULL THEN 4 ELSE 0 END)
         + (CASE WHEN r.zone_type IS NOT NULL THEN 2 ELSE 0 END)
         + (CASE WHEN r.trade IS NOT NULL THEN 1 ELSE 0 END) DESC, r.created_at
  LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.campus_route_team(uuid,uuid,text,text,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tg_campus_issue_route()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _members uuid[]; _team text;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.team_id IS NULL THEN
    NEW.team_id := public.campus_route_team(NEW.university_id, NEW.facility_id, NEW.zone_type, NEW.trade, NEW.item_code);
  END IF;
  IF NEW.team_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.team_id IS DISTINCT FROM OLD.team_id) THEN
    SELECT member_ids, name INTO _members, _team FROM public.campus_maintenance_teams WHERE id = NEW.team_id;
    IF NEW.assigned_to IS NULL THEN NEW.assigned_to := _team; END IF;
    PERFORM public._notify_users(_members, 'maintenance', 'campus_issue_assigned',
      'Campus maintenance: ' || NEW.title,
      'New ' || NEW.priority || ' priority request routed to ' || _team || '.',
      '/admin/university-portal', jsonb_build_object('campus_issue_id', NEW.id));
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_campus_issue_route BEFORE INSERT OR UPDATE OF team_id ON public.campus_maintenance_issues
  FOR EACH ROW EXECUTE FUNCTION public.tg_campus_issue_route();

CREATE TABLE public.campus_inspection_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  facility_id uuid REFERENCES public.campus_facilities(id) ON DELETE CASCADE,
  zone_type text NOT NULL,
  task text NOT NULL,
  equipment text,
  every_days integer NOT NULL CHECK (every_days > 0),
  next_due date NOT NULL DEFAULT ((now() AT TIME ZONE 'Africa/Johannesburg')::date),
  last_done_at timestamptz,
  team_id uuid REFERENCES public.campus_maintenance_teams(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  last_reminded_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campus_inspection_institutional_zone
    CHECK (zone_type IN ('office','admin_block','lecture_hall','library','laboratory','ablution','passage','parking','garden','dining','sports'))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campus_inspection_schedules TO authenticated;
GRANT ALL ON public.campus_inspection_schedules TO service_role;
ALTER TABLE public.campus_inspection_schedules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "University staff manage own inspection schedules" ON public.campus_inspection_schedules FOR ALL TO authenticated
  USING (public.can_manage_university(university_id)) WITH CHECK (public.can_manage_university(university_id));

CREATE TABLE public.campus_inspection_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL REFERENCES public.campus_inspection_schedules(id) ON DELETE CASCADE,
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  done_on date NOT NULL DEFAULT ((now() AT TIME ZONE 'Africa/Johannesburg')::date),
  outcome text NOT NULL DEFAULT 'pass' CHECK (outcome IN ('pass','issues_found')),
  notes text,
  issue_id uuid REFERENCES public.campus_maintenance_issues(id) ON DELETE SET NULL,
  done_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campus_inspection_logs TO authenticated;
GRANT ALL ON public.campus_inspection_logs TO service_role;
ALTER TABLE public.campus_inspection_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "University staff manage own inspection logs" ON public.campus_inspection_logs FOR ALL TO authenticated
  USING (public.can_manage_university(university_id)) WITH CHECK (public.can_manage_university(university_id));

-- Completing an inspection moves the next due date forward from the day it was done.
CREATE OR REPLACE FUNCTION public.tg_campus_inspection_done()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.campus_inspection_schedules s
     SET last_done_at = now(),
         next_due = NEW.done_on + s.every_days,
         last_reminded_on = NULL
   WHERE s.id = NEW.schedule_id AND s.university_id = NEW.university_id;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_campus_inspection_done AFTER INSERT ON public.campus_inspection_logs
  FOR EACH ROW EXECUTE FUNCTION public.tg_campus_inspection_done();

-- Daily reminders: due within 3 days or overdue, once per schedule per day.
-- Sent to the responsible team, or to all of the university's staff when no team is set.
CREATE OR REPLACE FUNCTION public.campus_inspection_reminders()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _today date := (now() AT TIME ZONE 'Africa/Johannesburg')::date; r record; _ids uuid[]; _n integer := 0;
BEGIN
  FOR r IN
    SELECT s.*, t.member_ids AS team_members
      FROM public.campus_inspection_schedules s
      LEFT JOIN public.campus_maintenance_teams t ON t.id = s.team_id
     WHERE s.active AND s.next_due <= _today + 3
       AND (s.last_reminded_on IS NULL OR s.last_reminded_on < _today)
  LOOP
    _ids := COALESCE(NULLIF(r.team_members, '{}'),
      ARRAY(SELECT a.user_id FROM public.staff_university_assignments a WHERE a.university_id = r.university_id));
    PERFORM public._notify_users(_ids, 'maintenance', 'campus_inspection_due',
      CASE WHEN r.next_due < _today THEN 'Inspection overdue: ' ELSE 'Inspection due: ' END || r.task,
      COALESCE(r.equipment || ' · ', '') ||
      CASE WHEN r.next_due < _today THEN (_today - r.next_due) || ' day(s) overdue'
           WHEN r.next_due = _today THEN 'due today'
           ELSE 'due ' || to_char(r.next_due, 'DD Mon') END,
      '/admin/university-portal', jsonb_build_object('campus_inspection_id', r.id));
    UPDATE public.campus_inspection_schedules SET last_reminded_on = _today WHERE id = r.id;
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;
REVOKE EXECUTE ON FUNCTION public.campus_inspection_reminders() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('campus-inspection-reminders', '0 5 * * *', $$SELECT public.campus_inspection_reminders();$$);