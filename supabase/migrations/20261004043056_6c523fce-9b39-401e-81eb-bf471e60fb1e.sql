CREATE TABLE public.residence_reps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  full_name text NOT NULL,
  email text,
  phone text,
  active boolean NOT NULL DEFAULT true,
  appointed_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (accommodation_id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.residence_reps TO authenticated;
GRANT ALL ON public.residence_reps TO service_role;
ALTER TABLE public.residence_reps ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_residence_rep(_accommodation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.residence_reps r
    WHERE r.accommodation_id = _accommodation_id AND r.user_id = auth.uid() AND r.active);
$$;
REVOKE ALL ON FUNCTION public.is_residence_rep(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_residence_rep(uuid) TO authenticated, service_role;

CREATE POLICY "res managers and staff manage reps" ON public.residence_reps FOR ALL TO authenticated
  USING (owns_accommodation(accommodation_id) OR is_portfolio_admin() OR staff_sees_accommodation(accommodation_id))
  WITH CHECK (owns_accommodation(accommodation_id) OR is_portfolio_admin() OR staff_sees_accommodation(accommodation_id));
CREATE POLICY "reps see own appointment" ON public.residence_reps FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE TRIGGER residence_reps_updated BEFORE UPDATE ON public.residence_reps FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Student reps may report issues for their residence.
DROP POLICY "reps and staff create maintenance" ON public.maintenance_requests;
CREATE POLICY "reps and staff create maintenance" ON public.maintenance_requests FOR INSERT TO authenticated
WITH CHECK ((status = 'open') AND (accommodation_id IS NOT NULL) AND (reporter_name IS NOT NULL) AND (
  ((reporter_role = 'staff') AND is_maintenance_operator(auth.uid()))
  OR ((reporter_role = 'house_rep') AND (is_resident_of(accommodation_id, room_id) OR is_residence_rep(accommodation_id)))));

CREATE TABLE public.transport_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  title text NOT NULL,
  direction text NOT NULL DEFAULT 'to_campus' CHECK (direction IN ('to_campus','from_campus')),
  departure_time time NOT NULL,
  days text[] NOT NULL DEFAULT ARRAY['Mon','Tue','Wed','Thu','Fri'],
  pickup_point text,
  destination text,
  notes text,
  active boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.transport_schedules TO authenticated;
GRANT ALL ON public.transport_schedules TO service_role;
ALTER TABLE public.transport_schedules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "res managers manage transport" ON public.transport_schedules FOR ALL TO authenticated
  USING (owns_accommodation(accommodation_id) OR is_portfolio_admin())
  WITH CHECK (owns_accommodation(accommodation_id) OR is_portfolio_admin());
CREATE POLICY "residents reps and staff view transport" ON public.transport_schedules FOR SELECT TO authenticated
  USING (is_resident_of(accommodation_id, NULL) OR is_residence_rep(accommodation_id) OR staff_sees_accommodation(accommodation_id));
CREATE TRIGGER transport_schedules_updated BEFORE UPDATE ON public.transport_schedules FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Announce new / changed bus times to every resident and student rep of the residence.
CREATE OR REPLACE FUNCTION public.tg_announce_transport()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _ids uuid[]; _res text;
BEGIN
  IF NOT NEW.active THEN RETURN NEW; END IF;
  SELECT name INTO _res FROM accommodations WHERE id = NEW.accommodation_id;
  SELECT array_agg(DISTINCT uid) INTO _ids FROM (
    SELECT s.user_id uid FROM allocations a JOIN rooms r ON r.id = a.room_id JOIN students s ON s.id = a.student_id
      WHERE r.accommodation_id = NEW.accommodation_id AND a.status IN ('pending','active') AND s.user_id IS NOT NULL
    UNION SELECT user_id FROM residence_reps WHERE accommodation_id = NEW.accommodation_id AND active) x;
  PERFORM _notify_users(coalesce(_ids, '{}'), 'transport', 'transport_schedule',
    CASE WHEN TG_OP = 'INSERT' THEN 'New bus schedule' ELSE 'Bus schedule updated' END || ' — ' || coalesce(_res,'your residence'),
    NEW.title || ': ' || CASE NEW.direction WHEN 'to_campus' THEN 'to campus' ELSE 'back to residence' END || ' at ' || to_char(NEW.departure_time,'HH24:MI')
      || ' (' || array_to_string(NEW.days, ', ') || ')' || coalesce(' from ' || NEW.pickup_point, ''),
    '/portal/transport', jsonb_build_object('schedule_id', NEW.id, 'accommodation_id', NEW.accommodation_id));
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_announce_transport() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER transport_schedules_announce AFTER INSERT OR UPDATE OF departure_time, days, direction, pickup_point, destination, title, active
  ON public.transport_schedules FOR EACH ROW EXECUTE FUNCTION public.tg_announce_transport();