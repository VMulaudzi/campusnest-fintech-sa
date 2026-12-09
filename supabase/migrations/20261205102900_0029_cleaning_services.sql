-- Residence cleaning: schedule of shared areas, logged cleans with checklist + photos,
-- student ratings / missed-clean reports, and untidy-room notes sent to students.

CREATE TABLE public.cleaning_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  name text NOT NULL,
  area_type text NOT NULL DEFAULT 'other' CHECK (area_type IN ('kitchen','bathroom','passage','study_room','tv_room','laundry','grounds','bins','other')),
  days text[] NOT NULL DEFAULT ARRAY['Mon','Tue','Wed','Thu','Fri'],
  clean_time time NOT NULL DEFAULT '08:00',
  checklist text[] NOT NULL DEFAULT '{}',
  assigned_cleaner text,
  active boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cleaning_areas_acc_idx ON public.cleaning_areas(accommodation_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cleaning_areas TO authenticated;
GRANT ALL ON public.cleaning_areas TO service_role;
ALTER TABLE public.cleaning_areas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "res managers manage cleaning areas" ON public.cleaning_areas FOR ALL TO authenticated
  USING (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin())
  WITH CHECK (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin());
CREATE POLICY "residents reps and staff view cleaning areas" ON public.cleaning_areas FOR SELECT TO authenticated
  USING (public.is_resident_of(accommodation_id, NULL) OR public.is_residence_rep(accommodation_id) OR public.staff_sees_accommodation(accommodation_id));
CREATE TRIGGER cleaning_areas_updated BEFORE UPDATE ON public.cleaning_areas FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.cleaning_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  area_id uuid NOT NULL REFERENCES public.cleaning_areas(id) ON DELETE CASCADE,
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  cleaned_on date NOT NULL DEFAULT ((now() AT TIME ZONE 'Africa/Johannesburg')::date),
  completed_at timestamptz NOT NULL DEFAULT now(),
  checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
  tasks_done integer NOT NULL DEFAULT 0,
  tasks_total integer NOT NULL DEFAULT 0,
  photo_paths text[] NOT NULL DEFAULT '{}',
  notes text,
  cleaned_by uuid DEFAULT auth.uid(),
  cleaner_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cleaning_logs_need_photo CHECK (cardinality(photo_paths) >= 1),
  CONSTRAINT cleaning_logs_task_counts CHECK (tasks_done >= 0 AND tasks_total >= 0 AND tasks_done <= tasks_total)
);
CREATE INDEX cleaning_logs_acc_day_idx ON public.cleaning_logs(accommodation_id, cleaned_on DESC);
CREATE INDEX cleaning_logs_area_idx ON public.cleaning_logs(area_id, cleaned_on DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cleaning_logs TO authenticated;
GRANT ALL ON public.cleaning_logs TO service_role;
ALTER TABLE public.cleaning_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "res managers manage cleaning logs" ON public.cleaning_logs FOR ALL TO authenticated
  USING (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin())
  WITH CHECK (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin());
CREATE POLICY "residents reps and staff view cleaning logs" ON public.cleaning_logs FOR SELECT TO authenticated
  USING (public.is_resident_of(accommodation_id, NULL) OR public.is_residence_rep(accommodation_id) OR public.staff_sees_accommodation(accommodation_id));

-- A log always belongs to the same residence as its area.
CREATE OR REPLACE FUNCTION public.tg_cleaning_log_scope()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT accommodation_id INTO NEW.accommodation_id FROM cleaning_areas WHERE id = NEW.area_id;
  IF NEW.accommodation_id IS NULL THEN RAISE EXCEPTION 'Unknown cleaning area'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cleaning_logs_scope BEFORE INSERT OR UPDATE OF area_id ON public.cleaning_logs
  FOR EACH ROW EXECUTE FUNCTION public.tg_cleaning_log_scope();

CREATE TABLE public.cleaning_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  area_id uuid REFERENCES public.cleaning_areas(id) ON DELETE SET NULL,
  log_id uuid REFERENCES public.cleaning_logs(id) ON DELETE SET NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  kind text NOT NULL CHECK (kind IN ('rating','missed')),
  rating integer CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  missed_on date,
  comment text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  response text,
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cleaning_feedback_rating_needed CHECK (kind <> 'rating' OR rating IS NOT NULL)
);
CREATE INDEX cleaning_feedback_acc_idx ON public.cleaning_feedback(accommodation_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cleaning_feedback TO authenticated;
GRANT ALL ON public.cleaning_feedback TO service_role;
ALTER TABLE public.cleaning_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY "students send cleaning feedback" ON public.cleaning_feedback FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND student_id = public.current_student_id()
    AND (public.is_resident_of(accommodation_id, NULL) OR public.is_residence_rep(accommodation_id)));
CREATE POLICY "authors and managers view cleaning feedback" ON public.cleaning_feedback FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin());
CREATE POLICY "managers resolve cleaning feedback" ON public.cleaning_feedback FOR UPDATE TO authenticated
  USING (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin())
  WITH CHECK (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin());

-- Residence owner plus active operations/full team members.
CREATE OR REPLACE FUNCTION public.residence_manager_user_ids(_accommodation_id uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT uid) FILTER (WHERE uid IS NOT NULL), '{}') FROM (
    SELECT a.owner_user_id uid FROM accommodations a WHERE a.id = _accommodation_id
    UNION
    SELECT m.member_user_id FROM accommodations a JOIN provider_team_members m ON m.owner_user_id = a.owner_user_id
      WHERE a.id = _accommodation_id AND m.status = 'active' AND m.access_level IN ('operations','full')
  ) x
$$;
REVOKE ALL ON FUNCTION public.residence_manager_user_ids(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.residence_manager_user_ids(uuid) TO service_role;

-- Students cannot pre-resolve their own feedback; area must be in the same residence.
CREATE OR REPLACE FUNCTION public.tg_cleaning_feedback_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.area_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM cleaning_areas WHERE id = NEW.area_id AND accommodation_id = NEW.accommodation_id) THEN
    RAISE EXCEPTION 'That area is not part of this residence';
  END IF;
  IF NEW.log_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM cleaning_logs WHERE id = NEW.log_id AND accommodation_id = NEW.accommodation_id) THEN
    RAISE EXCEPTION 'That clean is not part of this residence';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'open'; NEW.response := NULL; NEW.resolved_by := NULL; NEW.resolved_at := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cleaning_feedback_guard BEFORE INSERT OR UPDATE ON public.cleaning_feedback
  FOR EACH ROW EXECUTE FUNCTION public.tg_cleaning_feedback_guard();

CREATE OR REPLACE FUNCTION public.tg_cleaning_feedback_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _res text; _area text;
BEGIN
  SELECT name INTO _res FROM accommodations WHERE id = NEW.accommodation_id;
  SELECT name INTO _area FROM cleaning_areas WHERE id = NEW.area_id;
  PERFORM _notify_users(public.residence_manager_user_ids(NEW.accommodation_id), 'cleaning',
    CASE NEW.kind WHEN 'missed' THEN 'cleaning_missed' ELSE 'cleaning_rating' END,
    CASE NEW.kind WHEN 'missed' THEN 'Missed clean reported' ELSE 'Cleaning rated ' || NEW.rating || '/5' END
      || ' — ' || coalesce(_res, 'your residence'),
    coalesce(_area, 'General') || coalesce(': ' || NEW.comment, ''),
    '/admin/cleaning?b=' || NEW.accommodation_id,
    jsonb_build_object('feedback_id', NEW.id, 'accommodation_id', NEW.accommodation_id));
  RETURN NEW;
END $$;
CREATE TRIGGER cleaning_feedback_notify AFTER INSERT ON public.cleaning_feedback
  FOR EACH ROW EXECUTE FUNCTION public.tg_cleaning_feedback_notify();

CREATE TABLE public.room_tidiness_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  note text NOT NULL,
  photo_paths text[] NOT NULL DEFAULT '{}',
  noted_by uuid DEFAULT auth.uid(),
  noted_by_name text,
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','tidied','resolved')),
  student_reply text,
  student_ack_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX room_tidiness_acc_idx ON public.room_tidiness_notes(accommodation_id, created_at DESC);
CREATE INDEX room_tidiness_student_idx ON public.room_tidiness_notes(student_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.room_tidiness_notes TO authenticated;
GRANT ALL ON public.room_tidiness_notes TO service_role;
ALTER TABLE public.room_tidiness_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "res managers manage tidiness notes" ON public.room_tidiness_notes FOR ALL TO authenticated
  USING (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin())
  WITH CHECK (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin());
CREATE POLICY "students view own tidiness notes" ON public.room_tidiness_notes FOR SELECT TO authenticated
  USING (student_id = public.current_student_id());

-- The student must currently live in the noted room, and the room must be in the residence.
CREATE OR REPLACE FUNCTION public.tg_room_tidiness_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM rooms WHERE id = NEW.room_id AND accommodation_id = NEW.accommodation_id) THEN
    RAISE EXCEPTION 'That room is not part of this residence';
  END IF;
  IF TG_OP = 'INSERT' AND NOT EXISTS (
    SELECT 1 FROM allocations WHERE room_id = NEW.room_id AND student_id = NEW.student_id AND status IN ('pending','active')) THEN
    RAISE EXCEPTION 'That student does not live in this room';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'sent'; NEW.student_reply := NULL; NEW.student_ack_at := NULL; NEW.resolved_at := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER room_tidiness_guard BEFORE INSERT OR UPDATE ON public.room_tidiness_notes
  FOR EACH ROW EXECUTE FUNCTION public.tg_room_tidiness_guard();

CREATE OR REPLACE FUNCTION public.tg_room_tidiness_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid; _room text; _res text;
BEGIN
  SELECT user_id INTO _uid FROM students WHERE id = NEW.student_id;
  SELECT room_number INTO _room FROM rooms WHERE id = NEW.room_id;
  SELECT name INTO _res FROM accommodations WHERE id = NEW.accommodation_id;
  IF _uid IS NOT NULL THEN
    PERFORM _notify_users(ARRAY[_uid], 'cleaning', 'room_tidiness',
      'Please tidy your room — ' || coalesce(_room, 'your room'),
      NEW.note, '/portal/cleaning',
      jsonb_build_object('note_id', NEW.id, 'accommodation_id', NEW.accommodation_id, 'residence', _res));
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER room_tidiness_notify AFTER INSERT ON public.room_tidiness_notes
  FOR EACH ROW EXECUTE FUNCTION public.tg_room_tidiness_notify();

-- Student confirms they have tidied up (optionally with a short reply).
CREATE OR REPLACE FUNCTION public.mark_room_tidied(_note_id uuid, _reply text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n room_tidiness_notes;
BEGIN
  SELECT * INTO _n FROM room_tidiness_notes WHERE id = _note_id;
  IF _n.id IS NULL OR _n.student_id IS DISTINCT FROM public.current_student_id() THEN
    RAISE EXCEPTION 'Note not found';
  END IF;
  IF _n.status <> 'sent' THEN RETURN; END IF;
  UPDATE room_tidiness_notes SET status = 'tidied', student_ack_at = now(),
    student_reply = nullif(left(trim(coalesce(_reply, '')), 500), '') WHERE id = _note_id;
  PERFORM _notify_users(public.residence_manager_user_ids(_n.accommodation_id), 'cleaning', 'room_tidied',
    'Student says their room is tidy', coalesce(nullif(trim(_reply), ''), 'Room tidied — please re-check.'),
    '/admin/cleaning?b=' || _n.accommodation_id, jsonb_build_object('note_id', _n.id));
END $$;
REVOKE ALL ON FUNCTION public.mark_room_tidied(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_room_tidied(uuid, text) TO authenticated;

-- Photo access: first folder is the residence id.
CREATE OR REPLACE FUNCTION public.can_manage_cleaning_photo(_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _folder text := split_part(_name, '/', 1);
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  IF public.is_portfolio_admin() THEN RETURN true; END IF;
  IF _folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
  RETURN public.owns_accommodation(_folder::uuid);
END $$;
REVOKE ALL ON FUNCTION public.can_manage_cleaning_photo(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_cleaning_photo(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.can_view_cleaning_photo(_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.can_manage_cleaning_photo(_name) THEN RETURN true; END IF;
  RETURN EXISTS (SELECT 1 FROM cleaning_logs l WHERE _name = ANY(l.photo_paths)
      AND (public.is_resident_of(l.accommodation_id, NULL) OR public.is_residence_rep(l.accommodation_id)
           OR public.staff_sees_accommodation(l.accommodation_id)))
    OR EXISTS (SELECT 1 FROM room_tidiness_notes n WHERE _name = ANY(n.photo_paths)
      AND n.student_id = public.current_student_id());
END $$;
REVOKE ALL ON FUNCTION public.can_view_cleaning_photo(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_cleaning_photo(text) TO authenticated;

CREATE POLICY "cleaning photos read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'cleaning-photos' AND public.can_view_cleaning_photo(name));
CREATE POLICY "cleaning photos upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'cleaning-photos' AND public.can_manage_cleaning_photo(name));
CREATE POLICY "cleaning photos delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'cleaning-photos' AND public.can_manage_cleaning_photo(name));
