-- ===== Alumni records =====
CREATE TABLE public.alumni (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  user_id uuid,
  full_name text NOT NULL,
  email text,
  phone text,
  student_number text,
  qualification text,
  faculty text,
  field_of_study text,
  graduation_year integer,
  employment_status text NOT NULL DEFAULT 'unknown',
  employer_name text,
  job_title text,
  industry text,
  work_location text,
  started_role_on date,
  linkedin_url text,
  open_to_mentor boolean NOT NULL DEFAULT false,
  mentor_topics text[] NOT NULL DEFAULT '{}',
  mentor_bio text,
  notes text,
  source text NOT NULL DEFAULT 'upload',
  status_updated_at timestamptz,
  invited_at timestamptz,
  joined_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alumni_source_chk CHECK (source IN ('upload','self','staff')),
  CONSTRAINT alumni_employment_status_chk CHECK (employment_status IN ('employed','self_employed','internship','further_study','seeking','not_seeking','unknown')),
  CONSTRAINT alumni_grad_year_chk CHECK (graduation_year IS NULL OR graduation_year BETWEEN 1950 AND 2100),
  CONSTRAINT alumni_name_chk CHECK (length(btrim(full_name)) BETWEEN 2 AND 200)
);
CREATE UNIQUE INDEX alumni_university_email_key ON public.alumni (university_id, lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX alumni_university_user_key ON public.alumni (university_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX alumni_user_idx ON public.alumni (user_id);
CREATE INDEX alumni_university_year_idx ON public.alumni (university_id, graduation_year);
COMMENT ON TABLE public.alumni IS 'University graduates (uploaded by staff or self-registered by former students). Staff of the university see full details; an alumnus sees and updates their own record.';

GRANT SELECT, INSERT, UPDATE, DELETE ON public.alumni TO authenticated;
GRANT ALL ON public.alumni TO service_role;
ALTER TABLE public.alumni ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.owns_alumni(_alumni_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.alumni a WHERE a.id = _alumni_id AND a.user_id = auth.uid())
$$;

CREATE OR REPLACE FUNCTION public.alumni_university(_alumni_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.university_id FROM public.alumni a WHERE a.id = _alumni_id
$$;

CREATE OR REPLACE FUNCTION public.is_alumnus_of(_university_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.alumni a WHERE a.university_id = _university_id AND a.user_id = auth.uid())
$$;

CREATE OR REPLACE FUNCTION public._my_verified_email()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT lower(u.email) FROM auth.users u WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL
$$;

CREATE POLICY "university staff manage their alumni" ON public.alumni
  FOR ALL TO authenticated
  USING (public.can_manage_university(university_id))
  WITH CHECK (public.can_manage_university(university_id));
CREATE POLICY "alumni read own record" ON public.alumni
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "graduates register themselves" ON public.alumni
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND source = 'self');
CREATE POLICY "alumni update own record" ON public.alumni
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Non-staff can only change their own career/mentoring details, never who or where the record belongs to.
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
    -- Linking an unclaimed record is only possible with the matching verified email.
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
CREATE TRIGGER trg_alumni_guard BEFORE INSERT OR UPDATE ON public.alumni
  FOR EACH ROW EXECUTE FUNCTION public.tg_alumni_guard();

-- Links any uploaded alumni records whose email matches the caller's verified email.
CREATE OR REPLACE FUNCTION public.claim_my_alumni_records()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _email text := public._my_verified_email();
  _n integer;
BEGIN
  IF auth.uid() IS NULL OR _email IS NULL THEN RETURN 0; END IF;
  UPDATE public.alumni a
     SET user_id = auth.uid(), joined_at = COALESCE(a.joined_at, now())
   WHERE a.user_id IS NULL
     AND lower(a.email) = _email
     AND NOT EXISTS (SELECT 1 FROM public.alumni b WHERE b.university_id = a.university_id AND b.user_id = auth.uid());
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n > 0 THEN
    UPDATE public.student_profiles SET graduated = true WHERE user_id = auth.uid();
  END IF;
  RETURN _n;
END $$;

-- ===== Mentorship =====
CREATE TABLE public.alumni_mentorship_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alumni_id uuid NOT NULL REFERENCES public.alumni(id) ON DELETE CASCADE,
  student_user_id uuid NOT NULL,
  student_name text,
  student_email text,
  topic text,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  mentor_reply text,
  mentor_contact text,
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alumni_mentorship_status_chk CHECK (status IN ('pending','accepted','declined','closed'))
);
CREATE INDEX alumni_mentorship_alumni_idx ON public.alumni_mentorship_requests (alumni_id, status);
CREATE INDEX alumni_mentorship_student_idx ON public.alumni_mentorship_requests (student_user_id);

GRANT SELECT ON public.alumni_mentorship_requests TO authenticated;
GRANT ALL ON public.alumni_mentorship_requests TO service_role;
ALTER TABLE public.alumni_mentorship_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "students read own mentorship requests" ON public.alumni_mentorship_requests
  FOR SELECT TO authenticated USING (student_user_id = auth.uid());
CREATE POLICY "mentors read requests sent to them" ON public.alumni_mentorship_requests
  FOR SELECT TO authenticated USING (public.owns_alumni(alumni_id));
CREATE POLICY "university staff read their alumni mentorships" ON public.alumni_mentorship_requests
  FOR SELECT TO authenticated USING (public.can_manage_university(public.alumni_university(alumni_id)));

CREATE OR REPLACE FUNCTION public.my_alumni_university_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT sp.university_id FROM public.student_profiles sp WHERE sp.user_id = auth.uid() AND sp.university_id IS NOT NULL
  UNION
  SELECT c.university_id FROM public.students s JOIN public.campuses c ON c.id = s.campus_id
   WHERE s.user_id = auth.uid() AND c.university_id IS NOT NULL
  UNION
  SELECT a.university_id FROM public.alumni a WHERE a.user_id = auth.uid()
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
   WHERE a.id = _alumni_id AND a.open_to_mentor AND a.user_id IS NOT NULL AND a.user_id <> _uid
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

CREATE OR REPLACE FUNCTION public.respond_mentorship_request(_request_id uuid, _accept boolean, _reply text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _r record;
  _a record;
BEGIN
  SELECT * INTO _r FROM public.alumni_mentorship_requests WHERE id = _request_id;
  IF _r.id IS NULL OR NOT public.owns_alumni(_r.alumni_id) THEN RAISE EXCEPTION 'Request not found'; END IF;
  IF _r.status <> 'pending' THEN RAISE EXCEPTION 'This request has already been answered'; END IF;
  SELECT * INTO _a FROM public.alumni WHERE id = _r.alumni_id;

  UPDATE public.alumni_mentorship_requests
     SET status = CASE WHEN _accept THEN 'accepted' ELSE 'declined' END,
         mentor_reply = NULLIF(btrim(left(COALESCE(_reply, ''), 2000)), ''),
         mentor_contact = CASE WHEN _accept THEN concat_ws(' · ', _a.email, _a.phone, _a.linkedin_url) END,
         responded_at = now(), updated_at = now()
   WHERE id = _request_id;

  PERFORM public._notify_users(ARRAY[_r.student_user_id], 'nexus', 'alumni_mentor_reply',
    CASE WHEN _accept THEN 'Your mentor said yes' ELSE 'Mentorship request declined' END,
    _a.full_name || CASE WHEN _accept THEN ' accepted your mentorship request.' ELSE ' cannot mentor right now.' END,
    '/portal/nexus/alumni', jsonb_build_object('request_id', _request_id));
END $$;

CREATE OR REPLACE FUNCTION public.close_mentorship_request(_request_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.alumni_mentorship_requests
     SET status = 'closed', updated_at = now()
   WHERE id = _request_id
     AND (student_user_id = auth.uid() OR public.owns_alumni(alumni_id))
     AND status IN ('pending','accepted');
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;
END $$;

-- ===== Events & news =====
CREATE TABLE public.alumni_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'event',
  title text NOT NULL,
  body text,
  starts_at timestamptz,
  location text,
  link_url text,
  is_published boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alumni_events_kind_chk CHECK (kind IN ('event','news')),
  CONSTRAINT alumni_events_title_chk CHECK (length(btrim(title)) BETWEEN 3 AND 200)
);
CREATE INDEX alumni_events_university_idx ON public.alumni_events (university_id, is_published, starts_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.alumni_events TO authenticated;
GRANT ALL ON public.alumni_events TO service_role;
ALTER TABLE public.alumni_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "university staff manage alumni events" ON public.alumni_events
  FOR ALL TO authenticated
  USING (public.can_manage_university(university_id))
  WITH CHECK (public.can_manage_university(university_id));
CREATE POLICY "alumni read published events" ON public.alumni_events
  FOR SELECT TO authenticated USING (is_published AND public.is_alumnus_of(university_id));

CREATE OR REPLACE FUNCTION public.tg_alumni_events_before()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN NEW.created_by := COALESCE(NEW.created_by, auth.uid()); END IF;
  IF NEW.is_published AND (TG_OP = 'INSERT' OR NOT OLD.is_published) THEN NEW.published_at := now(); END IF;
  IF NOT NEW.is_published THEN NEW.published_at := NULL; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER trg_alumni_events_before BEFORE INSERT OR UPDATE ON public.alumni_events
  FOR EACH ROW EXECUTE FUNCTION public.tg_alumni_events_before();

CREATE OR REPLACE FUNCTION public.tg_alumni_events_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.is_published AND (TG_OP = 'INSERT' OR NOT OLD.is_published) THEN
    PERFORM public._notify_users(
      ARRAY(SELECT a.user_id FROM public.alumni a WHERE a.university_id = NEW.university_id AND a.user_id IS NOT NULL),
      'nexus', 'alumni_event',
      CASE WHEN NEW.kind = 'news' THEN 'Alumni news: ' ELSE 'Alumni event: ' END || NEW.title,
      left(COALESCE(NEW.body, ''), 240),
      '/portal/nexus/alumni', jsonb_build_object('event_id', NEW.id));
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_alumni_events_notify AFTER INSERT OR UPDATE OF is_published ON public.alumni_events
  FOR EACH ROW EXECUTE FUNCTION public.tg_alumni_events_notify();

-- ===== Alumni job posts =====
ALTER TABLE public.opportunities ADD COLUMN IF NOT EXISTS alumni_id uuid REFERENCES public.alumni(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS opportunities_alumni_idx ON public.opportunities (alumni_id) WHERE alumni_id IS NOT NULL;
COMMENT ON COLUMN public.opportunities.alumni_id IS 'Alumnus who posted this listing; it stays hidden until their university approves it.';

CREATE POLICY "alumni submit job posts" ON public.opportunities
  FOR INSERT TO authenticated
  WITH CHECK (source = 'alumni'::public.opportunity_source AND posted_by = auth.uid() AND is_active = false
              AND alumni_id IS NOT NULL AND public.owns_alumni(alumni_id));
CREATE POLICY "alumni edit own pending posts" ON public.opportunities
  FOR UPDATE TO authenticated
  USING (source = 'alumni'::public.opportunity_source AND posted_by = auth.uid() AND is_active = false)
  WITH CHECK (source = 'alumni'::public.opportunity_source AND posted_by = auth.uid() AND is_active = false
              AND alumni_id IS NOT NULL AND public.owns_alumni(alumni_id));
CREATE POLICY "alumni delete own posts" ON public.opportunities
  FOR DELETE TO authenticated
  USING (source = 'alumni'::public.opportunity_source AND posted_by = auth.uid());
CREATE POLICY "university staff read alumni posts" ON public.opportunities
  FOR SELECT TO authenticated
  USING (alumni_id IS NOT NULL AND public.can_manage_university(public.alumni_university(alumni_id)));
CREATE POLICY "university staff review alumni posts" ON public.opportunities
  FOR UPDATE TO authenticated
  USING (alumni_id IS NOT NULL AND public.can_manage_university(public.alumni_university(alumni_id)))
  WITH CHECK (source = 'alumni'::public.opportunity_source AND alumni_id IS NOT NULL
              AND public.can_manage_university(public.alumni_university(alumni_id)));
CREATE POLICY "university staff remove alumni posts" ON public.opportunities
  FOR DELETE TO authenticated
  USING (alumni_id IS NOT NULL AND public.can_manage_university(public.alumni_university(alumni_id)));

CREATE OR REPLACE FUNCTION public.tg_alumni_post_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uni uuid;
BEGIN
  IF NEW.alumni_id IS NULL OR NEW.source <> 'alumni'::public.opportunity_source THEN RETURN NEW; END IF;
  _uni := public.alumni_university(NEW.alumni_id);
  IF TG_OP = 'INSERT' THEN
    PERFORM public._notify_users(
      ARRAY(SELECT s.user_id FROM public.staff_university_assignments s WHERE s.university_id = _uni),
      'nexus', 'alumni_job_post', 'Alumni job post to review', NEW.title || ' — ' || COALESCE(NEW.provider_org, ''),
      '/admin/university-portal', jsonb_build_object('opportunity_id', NEW.id));
  ELSIF NEW.is_active AND NOT OLD.is_active AND NEW.posted_by IS NOT NULL THEN
    PERFORM public._notify_users(ARRAY[NEW.posted_by], 'nexus', 'alumni_job_post',
      'Your job post is live', NEW.title || ' is now visible to students.',
      '/portal/nexus/alumni', jsonb_build_object('opportunity_id', NEW.id));
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_alumni_post_notify AFTER INSERT OR UPDATE OF is_active ON public.opportunities
  FOR EACH ROW EXECUTE FUNCTION public.tg_alumni_post_notify();

-- ===== Function privileges =====
REVOKE ALL ON FUNCTION public.owns_alumni(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.alumni_university(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_alumnus_of(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._my_verified_email() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_my_alumni_records() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_alumni_university_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_alumni_mentors() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_alumni_mentor(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.respond_mentorship_request(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.close_mentorship_request(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tg_alumni_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_alumni_events_notify() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_alumni_post_notify() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owns_alumni(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.alumni_university(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_alumnus_of(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_my_alumni_records() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_alumni_university_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_alumni_mentors() TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_alumni_mentor(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_mentorship_request(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_mentorship_request(uuid) TO authenticated;