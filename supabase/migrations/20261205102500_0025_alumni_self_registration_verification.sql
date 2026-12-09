ALTER TABLE public.alumni ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN public.alumni.verified IS 'Uploaded/staff records and records claimed by verified email are verified; self-registered graduates stay unverified (no mentor listing, events or alumni access) until their university confirms them.';

CREATE OR REPLACE FUNCTION public.tg_alumni_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF _uid IS NOT NULL AND NOT public.can_manage_university(NEW.university_id) THEN
      NEW.source := 'self';
      NEW.user_id := _uid;
      NEW.email := COALESCE(public._my_verified_email(), (SELECT lower(email) FROM auth.users WHERE id = _uid));
      NEW.joined_at := now();
      NEW.invited_at := NULL;
      NEW.notes := NULL;
      NEW.created_by := _uid;
      NEW.verified := false;
    ELSE
      NEW.created_by := COALESCE(NEW.created_by, _uid);
    END IF;
    IF NEW.employment_status <> 'unknown' THEN NEW.status_updated_at := now(); END IF;
    RETURN NEW;
  END IF;

  IF _uid IS NOT NULL AND NOT public.can_manage_university(OLD.university_id) THEN
    NEW.university_id := OLD.university_id;
    NEW.source := OLD.source;
    NEW.invited_at := OLD.invited_at;
    NEW.created_by := OLD.created_by;
    NEW.student_number := OLD.student_number;
    NEW.notes := OLD.notes;
    NEW.email := OLD.email;
    NEW.verified := OLD.verified;
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      IF OLD.user_id IS NULL AND NEW.user_id = _uid AND OLD.email IS NOT NULL
         AND lower(OLD.email) = public._my_verified_email() THEN
        NEW.joined_at := COALESCE(OLD.joined_at, now());
      ELSE
        NEW.user_id := OLD.user_id;
        NEW.joined_at := OLD.joined_at;
      END IF;
    ELSE
      NEW.joined_at := OLD.joined_at;
    END IF;
  END IF;

  IF NEW.employment_status IS DISTINCT FROM OLD.employment_status
     OR NEW.employer_name IS DISTINCT FROM OLD.employer_name
     OR NEW.job_title IS DISTINCT FROM OLD.job_title THEN
    NEW.status_updated_at := now();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.tg_alumni_self_registered_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.source = 'self' AND NOT NEW.verified THEN
    PERFORM public._notify_users(
      ARRAY(SELECT s.user_id FROM public.staff_university_assignments s WHERE s.university_id = NEW.university_id),
      'nexus', 'alumni_self_registered', 'Graduate to confirm',
      NEW.full_name || ' says they graduated from your university. Confirm them in the Alumni tab.',
      '/admin/university-portal', jsonb_build_object('alumni_id', NEW.id));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_alumni_self_registered_notify ON public.alumni;
CREATE TRIGGER trg_alumni_self_registered_notify AFTER INSERT ON public.alumni
  FOR EACH ROW EXECUTE FUNCTION public.tg_alumni_self_registered_notify();
REVOKE ALL ON FUNCTION public.tg_alumni_self_registered_notify() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_alumnus_of(_university_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.alumni a WHERE a.university_id = _university_id AND a.user_id = auth.uid() AND a.verified)
$$;

CREATE OR REPLACE FUNCTION public.my_alumni_university_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT sp.university_id FROM public.student_profiles sp WHERE sp.user_id = auth.uid() AND sp.university_id IS NOT NULL
  UNION
  SELECT c.university_id FROM public.students s JOIN public.campuses c ON c.id = s.campus_id
   WHERE s.user_id = auth.uid() AND c.university_id IS NOT NULL
  UNION
  SELECT a.university_id FROM public.alumni a WHERE a.user_id = auth.uid() AND a.verified
$$;

CREATE OR REPLACE FUNCTION public.list_alumni_mentors()
RETURNS TABLE (
  id uuid, full_name text, job_title text, employer_name text, industry text,
  field_of_study text, qualification text, graduation_year integer,
  mentor_topics text[], mentor_bio text, linkedin_url text, university_name text
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.id, a.full_name, a.job_title, a.employer_name, a.industry,
         a.field_of_study, a.qualification, a.graduation_year,
         a.mentor_topics, a.mentor_bio, a.linkedin_url, u.name
    FROM public.alumni a JOIN public.universities u ON u.id = a.university_id
   WHERE auth.uid() IS NOT NULL
     AND a.open_to_mentor
     AND a.verified
     AND a.user_id IS NOT NULL
     AND a.user_id <> auth.uid()
     AND a.university_id IN (SELECT public.my_alumni_university_ids())
   ORDER BY a.graduation_year DESC NULLS LAST, a.full_name
$$;

CREATE OR REPLACE FUNCTION public.request_alumni_mentor(_alumni_id uuid, _topic text, _message text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _mentor record;
  _name text;
  _email text;
  _id uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Please sign in first'; END IF;
  IF _message IS NULL OR length(btrim(_message)) < 10 THEN RAISE EXCEPTION 'Please write a short message (at least 10 characters)'; END IF;
  IF length(_message) > 2000 THEN RAISE EXCEPTION 'Message is too long (2000 characters max)'; END IF;

  SELECT a.* INTO _mentor FROM public.alumni a
   WHERE a.id = _alumni_id AND a.open_to_mentor AND a.verified AND a.user_id IS NOT NULL AND a.user_id <> _uid
     AND a.university_id IN (SELECT public.my_alumni_university_ids());
  IF _mentor.id IS NULL THEN RAISE EXCEPTION 'This mentor is not available'; END IF;

  IF EXISTS (SELECT 1 FROM public.alumni_mentorship_requests r
              WHERE r.alumni_id = _alumni_id AND r.student_user_id = _uid AND r.status = 'pending') THEN
    RAISE EXCEPTION 'You already have a request waiting with this mentor';
  END IF;
  IF (SELECT count(*) FROM public.alumni_mentorship_requests r
       WHERE r.student_user_id = _uid AND r.status = 'pending') >= 5 THEN
    RAISE EXCEPTION 'You have 5 requests waiting already — wait for a reply first';
  END IF;

  SELECT p.full_name INTO _name FROM public.profiles p WHERE p.id = _uid;
  SELECT u.email INTO _email FROM auth.users u WHERE u.id = _uid;

  INSERT INTO public.alumni_mentorship_requests (alumni_id, student_user_id, student_name, student_email, topic, message)
  VALUES (_alumni_id, _uid, COALESCE(NULLIF(_name, ''), 'A student'), _email, NULLIF(btrim(_topic), ''), btrim(_message))
  RETURNING id INTO _id;

  PERFORM public._notify_users(ARRAY[_mentor.user_id], 'nexus', 'alumni_mentor_request',
    'New mentorship request',
    COALESCE(NULLIF(_name, ''), 'A student') || ' would like you to mentor them.',
    '/portal/nexus/alumni', jsonb_build_object('request_id', _id));
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.tg_alumni_events_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.is_published AND (TG_OP = 'INSERT' OR NOT OLD.is_published) THEN
    PERFORM public._notify_users(
      ARRAY(SELECT a.user_id FROM public.alumni a WHERE a.university_id = NEW.university_id AND a.user_id IS NOT NULL AND a.verified),
      'nexus', 'alumni_event',
      CASE WHEN NEW.kind = 'news' THEN 'Alumni news: ' ELSE 'Alumni event: ' END || NEW.title,
      left(COALESCE(NEW.body, ''), 240),
      '/portal/nexus/alumni', jsonb_build_object('event_id', NEW.id));
  END IF;
  RETURN NEW;
END $$;

-- Job posts may only come from confirmed alumni.
DROP POLICY IF EXISTS "alumni submit job posts" ON public.opportunities;
CREATE POLICY "alumni submit job posts" ON public.opportunities
  FOR INSERT TO authenticated
  WITH CHECK (source = 'alumni'::public.opportunity_source AND posted_by = auth.uid() AND is_active = false
              AND alumni_id IS NOT NULL AND public.owns_alumni(alumni_id)
              AND public.is_alumnus_of(public.alumni_university(alumni_id)));