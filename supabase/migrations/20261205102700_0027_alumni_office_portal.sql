-- Graduate & Alumni Office: institution-scoped alumni officers, partners, partner links,
-- alumni messages, mentor suggestions and partner opportunities.

CREATE OR REPLACE FUNCTION public.can_manage_alumni(_university_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _university_id IS NOT NULL AND (
    public.can_manage_university(_university_id)
    OR (public.has_role(auth.uid(), 'alumni_officer'::public.app_role)
        AND _university_id = public.staff_university_id())
  );
$$;
REVOKE ALL ON FUNCTION public.can_manage_alumni(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_alumni(uuid) TO authenticated, service_role;

-- Existing alumni rules now also admit the institution's alumni officers.
DROP POLICY IF EXISTS "university staff manage their alumni" ON public.alumni;
CREATE POLICY "university staff manage their alumni" ON public.alumni
  FOR ALL TO authenticated
  USING (public.can_manage_alumni(university_id))
  WITH CHECK (public.can_manage_alumni(university_id));

DROP POLICY IF EXISTS "university staff manage alumni events" ON public.alumni_events;
CREATE POLICY "university staff manage alumni events" ON public.alumni_events
  FOR ALL TO authenticated
  USING (public.can_manage_alumni(university_id))
  WITH CHECK (public.can_manage_alumni(university_id));

DROP POLICY IF EXISTS "university staff read their alumni mentorships" ON public.alumni_mentorship_requests;
CREATE POLICY "university staff read their alumni mentorships" ON public.alumni_mentorship_requests
  FOR SELECT TO authenticated
  USING (public.can_manage_alumni(public.alumni_university(alumni_id)));

DROP POLICY IF EXISTS "university staff read alumni posts" ON public.opportunities;
CREATE POLICY "university staff read alumni posts" ON public.opportunities
  FOR SELECT TO authenticated
  USING (alumni_id IS NOT NULL AND public.can_manage_alumni(public.alumni_university(alumni_id)));
DROP POLICY IF EXISTS "university staff remove alumni posts" ON public.opportunities;
CREATE POLICY "university staff remove alumni posts" ON public.opportunities
  FOR DELETE TO authenticated
  USING (alumni_id IS NOT NULL AND public.can_manage_alumni(public.alumni_university(alumni_id)));
DROP POLICY IF EXISTS "university staff review alumni posts" ON public.opportunities;
CREATE POLICY "university staff review alumni posts" ON public.opportunities
  FOR UPDATE TO authenticated
  USING (alumni_id IS NOT NULL AND public.can_manage_alumni(public.alumni_university(alumni_id)))
  WITH CHECK (source = 'alumni'::public.opportunity_source AND alumni_id IS NOT NULL
              AND public.can_manage_alumni(public.alumni_university(alumni_id)));

CREATE OR REPLACE FUNCTION public.tg_alumni_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF _uid IS NOT NULL AND NOT public.can_manage_alumni(NEW.university_id) THEN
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

  IF _uid IS NOT NULL AND NOT public.can_manage_alumni(OLD.university_id) THEN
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
      NEW.full_name || ' says they graduated from your university. Confirm them in the Alumni Office.',
      '/admin/alumni-office', jsonb_build_object('alumni_id', NEW.id));
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_alumni_self_registered_notify() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- partners
CREATE TABLE public.alumni_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'employer',
  industry text,
  contact_name text,
  contact_email text,
  contact_phone text,
  website text,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alumni_partners_kind_check CHECK (kind IN ('employer','bursary_funder','industry_body','professional_body','government','ngo','other')),
  CONSTRAINT alumni_partners_name_check CHECK (length(btrim(name)) BETWEEN 2 AND 200)
);
CREATE UNIQUE INDEX alumni_partners_uni_name_key ON public.alumni_partners (university_id, lower(btrim(name)));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.alumni_partners TO authenticated;
GRANT ALL ON public.alumni_partners TO service_role;
ALTER TABLE public.alumni_partners ENABLE ROW LEVEL SECURITY;
CREATE POLICY "alumni office manages partners" ON public.alumni_partners
  FOR ALL TO authenticated
  USING (public.can_manage_alumni(university_id))
  WITH CHECK (public.can_manage_alumni(university_id));

CREATE OR REPLACE FUNCTION public.alumni_partner_university(_partner_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.university_id FROM public.alumni_partners p WHERE p.id = _partner_id
$$;
REVOKE ALL ON FUNCTION public.alumni_partner_university(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alumni_partner_university(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.tg_alumni_partner_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN NEW.created_by := COALESCE(NEW.created_by, auth.uid()); END IF;
  IF TG_OP = 'UPDATE' THEN NEW.university_id := OLD.university_id; NEW.created_by := OLD.created_by; END IF;
  NEW.name := btrim(NEW.name);
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER trg_alumni_partner_touch BEFORE INSERT OR UPDATE ON public.alumni_partners
  FOR EACH ROW EXECUTE FUNCTION public.tg_alumni_partner_touch();

CREATE TABLE public.alumni_partner_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.alumni_partners(id) ON DELETE CASCADE,
  alumni_id uuid NOT NULL REFERENCES public.alumni(id) ON DELETE CASCADE,
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  relationship text NOT NULL DEFAULT 'employed',
  started_on date,
  ended_on date,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alumni_partner_links_rel_check CHECK (relationship IN ('employed','internship','learnership','graduate_programme','bursary','mentoring','volunteering','other')),
  CONSTRAINT alumni_partner_links_unique UNIQUE (partner_id, alumni_id, relationship)
);
CREATE INDEX alumni_partner_links_alumni_idx ON public.alumni_partner_links (alumni_id);
CREATE INDEX alumni_partner_links_uni_idx ON public.alumni_partner_links (university_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.alumni_partner_links TO authenticated;
GRANT ALL ON public.alumni_partner_links TO service_role;
ALTER TABLE public.alumni_partner_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "alumni office manages partner links" ON public.alumni_partner_links
  FOR ALL TO authenticated
  USING (public.can_manage_alumni(university_id))
  WITH CHECK (public.can_manage_alumni(university_id));

CREATE OR REPLACE FUNCTION public.tg_alumni_partner_link_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _p uuid;
  _a uuid;
BEGIN
  SELECT university_id INTO _p FROM public.alumni_partners WHERE id = NEW.partner_id;
  SELECT university_id INTO _a FROM public.alumni WHERE id = NEW.alumni_id;
  IF _p IS NULL OR _a IS NULL OR _p <> _a THEN
    RAISE EXCEPTION 'The graduate and the partner must belong to the same institution';
  END IF;
  IF NEW.ended_on IS NOT NULL AND NEW.started_on IS NOT NULL AND NEW.ended_on < NEW.started_on THEN
    RAISE EXCEPTION 'The end date cannot be before the start date';
  END IF;
  NEW.university_id := _p;
  IF TG_OP = 'INSERT' THEN NEW.created_by := COALESCE(NEW.created_by, auth.uid()); ELSE NEW.created_by := OLD.created_by; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_alumni_partner_link_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_alumni_partner_link_guard BEFORE INSERT OR UPDATE ON public.alumni_partner_links
  FOR EACH ROW EXECUTE FUNCTION public.tg_alumni_partner_link_guard();

-- --------------------------------------------- partner opportunities on Nexus
ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS alumni_partner_id uuid REFERENCES public.alumni_partners(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS opportunities_alumni_partner_idx ON public.opportunities (alumni_partner_id);

CREATE POLICY "alumni office manages partner opportunities" ON public.opportunities
  FOR ALL TO authenticated
  USING (alumni_partner_id IS NOT NULL AND public.can_manage_alumni(public.alumni_partner_university(alumni_partner_id)))
  WITH CHECK (alumni_partner_id IS NOT NULL
              AND source = 'admin'::public.opportunity_source
              AND alumni_id IS NULL AND employer_id IS NULL
              AND public.can_manage_alumni(public.alumni_partner_university(alumni_partner_id)));

-- ------------------------------------------------------------ messages
CREATE TABLE public.alumni_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'general',
  subject text NOT NULL,
  body text NOT NULL,
  link_url text,
  audience jsonb NOT NULL DEFAULT '{}'::jsonb,
  notified_count integer NOT NULL DEFAULT 0,
  without_account_count integer NOT NULL DEFAULT 0,
  sent_by uuid,
  sent_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alumni_messages_kind_check CHECK (kind IN ('event','opportunity','mentorship','news','general'))
);
CREATE INDEX alumni_messages_uni_idx ON public.alumni_messages (university_id, sent_at DESC);
GRANT SELECT ON public.alumni_messages TO authenticated;
GRANT ALL ON public.alumni_messages TO service_role;
ALTER TABLE public.alumni_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "alumni office reads messages" ON public.alumni_messages
  FOR SELECT TO authenticated USING (public.can_manage_alumni(university_id));

CREATE TABLE public.alumni_message_recipients (
  message_id uuid NOT NULL REFERENCES public.alumni_messages(id) ON DELETE CASCADE,
  alumni_id uuid NOT NULL REFERENCES public.alumni(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, alumni_id)
);
CREATE INDEX alumni_message_recipients_user_idx ON public.alumni_message_recipients (user_id, created_at DESC);
GRANT SELECT ON public.alumni_message_recipients TO authenticated;
GRANT ALL ON public.alumni_message_recipients TO service_role;
ALTER TABLE public.alumni_message_recipients ENABLE ROW LEVEL SECURITY;
CREATE POLICY "graduates read their own messages" ON public.alumni_message_recipients
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.is_alumni_message_recipient(_message_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.alumni_message_recipients r WHERE r.message_id = _message_id AND r.user_id = auth.uid())
$$;
REVOKE ALL ON FUNCTION public.is_alumni_message_recipient(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_alumni_message_recipient(uuid) TO authenticated, service_role;

CREATE POLICY "graduates read messages sent to them" ON public.alumni_messages
  FOR SELECT TO authenticated USING (public.is_alumni_message_recipient(id));

-- Who a message would reach. Office-only; mirrors the filters on the compose screen.
CREATE OR REPLACE FUNCTION public.alumni_audience(_university_id uuid, _audience jsonb)
RETURNS TABLE (alumni_id uuid, full_name text, email text, graduation_year integer, can_notify boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _a jsonb := COALESCE(_audience, '{}'::jsonb);
  _yf int := NULLIF(_a->>'year_from', '')::int;
  _yt int := NULLIF(_a->>'year_to', '')::int;
  _statuses text[];
  _field text := NULLIF(btrim(COALESCE(_a->>'field', '')), '');
  _mentors text := COALESCE(NULLIF(_a->>'mentors', ''), 'any');
  _partner uuid := NULLIF(_a->>'partner_id', '')::uuid;
BEGIN
  IF NOT public.can_manage_alumni(_university_id) THEN
    RAISE EXCEPTION 'You cannot message alumni of this institution';
  END IF;
  IF jsonb_typeof(_a->'statuses') = 'array' THEN
    _statuses := ARRAY(SELECT jsonb_array_elements_text(_a->'statuses'));
    IF cardinality(_statuses) = 0 THEN _statuses := NULL; END IF;
  END IF;
  IF _field IS NOT NULL THEN
    _field := replace(replace(replace(_field, '\', '\\'), '%', '\%'), '_', '\_');
  END IF;
  RETURN QUERY
  SELECT a.id, a.full_name, a.email, a.graduation_year, (a.user_id IS NOT NULL AND a.verified)
    FROM public.alumni a
   WHERE a.university_id = _university_id
     AND (_yf IS NULL OR a.graduation_year >= _yf)
     AND (_yt IS NULL OR a.graduation_year <= _yt)
     AND (_statuses IS NULL OR a.employment_status = ANY (_statuses))
     AND (_field IS NULL OR concat_ws(' ', a.field_of_study, a.qualification, a.faculty, a.industry) ILIKE '%' || _field || '%')
     AND (_mentors = 'any' OR (_mentors = 'only' AND a.open_to_mentor) OR (_mentors = 'not' AND NOT a.open_to_mentor))
     AND (_partner IS NULL OR EXISTS (SELECT 1 FROM public.alumni_partner_links l WHERE l.alumni_id = a.id AND l.partner_id = _partner))
   ORDER BY a.full_name;
END $$;
REVOKE ALL ON FUNCTION public.alumni_audience(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alumni_audience(uuid, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.send_alumni_message(
  _university_id uuid, _kind text, _subject text, _body text, _link_url text, _audience jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _id uuid;
  _link text := NULLIF(btrim(COALESCE(_link_url, '')), '');
  _notify uuid[];
  _alumni uuid[];
  _without int;
BEGIN
  IF NOT public.can_manage_alumni(_university_id) THEN
    RAISE EXCEPTION 'You cannot message alumni of this institution';
  END IF;
  IF _kind IS NULL OR _kind NOT IN ('event','opportunity','mentorship','news','general') THEN
    RAISE EXCEPTION 'Choose what the message is about';
  END IF;
  IF _subject IS NULL OR length(btrim(_subject)) < 3 OR length(_subject) > 150 THEN
    RAISE EXCEPTION 'The subject must be between 3 and 150 characters';
  END IF;
  IF _body IS NULL OR length(btrim(_body)) < 10 OR length(_body) > 4000 THEN
    RAISE EXCEPTION 'The message must be between 10 and 4000 characters';
  END IF;
  IF _link IS NOT NULL AND _link !~* '^https?://[^\s]+$' THEN
    RAISE EXCEPTION 'Links must start with https://';
  END IF;
  IF (SELECT count(*) FROM public.alumni_messages m
       WHERE m.university_id = _university_id AND m.sent_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'Daily limit reached: 20 alumni messages per institution per day';
  END IF;

  SELECT array_agg(x.alumni_id) FILTER (WHERE x.can_notify),
         count(*) FILTER (WHERE NOT x.can_notify)
    INTO _alumni, _without
    FROM public.alumni_audience(_university_id, _audience) x;

  IF COALESCE(cardinality(_alumni), 0) = 0 THEN
    RAISE EXCEPTION 'Nobody in this group has joined Grow-Link yet — copy their email addresses instead';
  END IF;

  SELECT array_agg(a.user_id) INTO _notify FROM public.alumni a WHERE a.id = ANY (_alumni);

  INSERT INTO public.alumni_messages (university_id, kind, subject, body, link_url, audience, notified_count, without_account_count, sent_by)
  VALUES (_university_id, _kind, btrim(_subject), btrim(_body), _link, COALESCE(_audience, '{}'::jsonb),
          cardinality(_alumni), COALESCE(_without, 0), auth.uid())
  RETURNING id INTO _id;

  INSERT INTO public.alumni_message_recipients (message_id, alumni_id, user_id)
  SELECT _id, a.id, a.user_id FROM public.alumni a WHERE a.id = ANY (_alumni) AND a.user_id IS NOT NULL;

  PERFORM public._notify_users(_notify, 'nexus', 'alumni_message', btrim(_subject),
    left(btrim(_body), 240), '/portal/nexus/alumni', jsonb_build_object('message_id', _id, 'kind', _kind));

  RETURN jsonb_build_object('message_id', _id, 'notified', cardinality(_alumni), 'without_account', COALESCE(_without, 0));
END $$;
REVOKE ALL ON FUNCTION public.send_alumni_message(uuid, text, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_alumni_message(uuid, text, text, text, text, jsonb) TO authenticated, service_role;

-- ------------------------------------------------------ mentor matching
CREATE TABLE public.alumni_mentor_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.alumni_mentorship_requests(id) ON DELETE CASCADE,
  alumni_id uuid NOT NULL REFERENCES public.alumni(id) ON DELETE CASCADE,
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  note text,
  suggested_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alumni_mentor_suggestions_unique UNIQUE (request_id, alumni_id)
);
GRANT SELECT ON public.alumni_mentor_suggestions TO authenticated;
GRANT ALL ON public.alumni_mentor_suggestions TO service_role;
ALTER TABLE public.alumni_mentor_suggestions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "alumni office reads mentor suggestions" ON public.alumni_mentor_suggestions
  FOR SELECT TO authenticated USING (public.can_manage_alumni(university_id));

CREATE OR REPLACE FUNCTION public.suggest_alumni_mentor(_request_id uuid, _alumni_id uuid, _note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _r record;
  _m record;
  _uni uuid;
  _id uuid;
  _n text := NULLIF(btrim(left(COALESCE(_note, ''), 500)), '');
BEGIN
  SELECT * INTO _r FROM public.alumni_mentorship_requests WHERE id = _request_id;
  IF _r.id IS NULL THEN RAISE EXCEPTION 'Request not found'; END IF;
  _uni := public.alumni_university(_r.alumni_id);
  IF NOT public.can_manage_alumni(_uni) THEN RAISE EXCEPTION 'Request not found'; END IF;

  SELECT * INTO _m FROM public.alumni a
   WHERE a.id = _alumni_id AND a.university_id = _uni
     AND a.open_to_mentor AND a.verified AND a.user_id IS NOT NULL AND a.user_id <> _r.student_user_id;
  IF _m.id IS NULL THEN RAISE EXCEPTION 'This mentor is not available'; END IF;
  IF _m.id = _r.alumni_id THEN RAISE EXCEPTION 'The student already asked this mentor'; END IF;

  INSERT INTO public.alumni_mentor_suggestions (request_id, alumni_id, university_id, note, suggested_by)
  VALUES (_request_id, _alumni_id, _uni, _n, auth.uid())
  ON CONFLICT (request_id, alumni_id) DO NOTHING
  RETURNING id INTO _id;
  IF _id IS NULL THEN RAISE EXCEPTION 'You already suggested this mentor to the student'; END IF;

  PERFORM public._notify_users(ARRAY[_r.student_user_id], 'nexus', 'alumni_mentor_suggestion',
    'Mentor suggestion from your alumni office',
    _m.full_name
      || CASE WHEN COALESCE(_m.job_title, _m.employer_name) IS NOT NULL
              THEN ' (' || concat_ws(' at ', _m.job_title, _m.employer_name) || ')' ELSE '' END
      || ' could be a good mentor for you. Open Alumni & mentors to send them a request.'
      || COALESCE(' Note: ' || _n, ''),
    '/portal/nexus/alumni', jsonb_build_object('suggested_alumni_id', _alumni_id, 'request_id', _request_id));
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.suggest_alumni_mentor(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.suggest_alumni_mentor(uuid, uuid, text) TO authenticated, service_role;