
-- Enums
CREATE TYPE public.opportunity_type AS ENUM (
  'bursary','scholarship','internship','learnership','graduate_programme','job','entrepreneurship','vacation_work'
);
CREATE TYPE public.opportunity_source AS ENUM ('admin','employer','ai_curated');
CREATE TYPE public.opportunity_app_status AS ENUM ('interested','applied','interview','offer','rejected','withdrawn');
CREATE TYPE public.gap_funding_status AS ENUM ('draft','submitted','under_review','approved','rejected','funded');

-- Student profiles used for AI matching
CREATE TABLE public.student_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  full_name text,
  qualification text,
  field_of_study text,
  university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL,
  year_of_study integer,
  expected_graduation_year integer,
  province text,
  skills text[] NOT NULL DEFAULT '{}',
  career_interests text[] NOT NULL DEFAULT '{}',
  cv_url text,
  linkedin_url text,
  bio text,
  graduated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_profiles TO authenticated;
GRANT ALL ON public.student_profiles TO service_role;
ALTER TABLE public.student_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_profile_all" ON public.student_profiles FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "admin_profiles_read" ON public.student_profiles FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'));
CREATE TRIGGER trg_student_profiles_updated BEFORE UPDATE ON public.student_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Employer orgs
CREATE TABLE public.employer_orgs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  sector text,
  contact_email text,
  contact_phone text,
  website text,
  owner_user_id uuid,
  is_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employer_orgs TO authenticated;
GRANT ALL ON public.employer_orgs TO service_role;
ALTER TABLE public.employer_orgs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "employer_orgs_read_verified" ON public.employer_orgs FOR SELECT TO authenticated
  USING (is_verified OR owner_user_id = auth.uid() OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'));
CREATE POLICY "employer_orgs_owner_write" ON public.employer_orgs FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = auth.uid());
CREATE POLICY "employer_orgs_owner_update" ON public.employer_orgs FOR UPDATE TO authenticated
  USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());
CREATE POLICY "employer_orgs_admin_all" ON public.employer_orgs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'super_admin'))
  WITH CHECK (public.has_role(auth.uid(),'super_admin'));
CREATE TRIGGER trg_employer_orgs_updated BEFORE UPDATE ON public.employer_orgs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Opportunities catalogue
CREATE TABLE public.opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type public.opportunity_type NOT NULL,
  title text NOT NULL,
  provider_org text NOT NULL,
  employer_id uuid REFERENCES public.employer_orgs(id) ON DELETE SET NULL,
  sector text,
  location text,
  province text,
  description text,
  eligibility jsonb NOT NULL DEFAULT '{}'::jsonb,
  application_url text,
  documents_required text[] NOT NULL DEFAULT '{}',
  opens_at date,
  closes_at date,
  is_active boolean NOT NULL DEFAULT true,
  source public.opportunity_source NOT NULL DEFAULT 'admin',
  posted_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX opportunities_active_closes_idx ON public.opportunities(is_active, closes_at);
CREATE INDEX opportunities_type_idx ON public.opportunities(type);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.opportunities TO authenticated;
GRANT ALL ON public.opportunities TO service_role;
ALTER TABLE public.opportunities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "opps_read_active" ON public.opportunities FOR SELECT TO authenticated
  USING (is_active OR posted_by = auth.uid() OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'));
CREATE POLICY "opps_admin_write" ON public.opportunities FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'))
  WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'));
CREATE POLICY "opps_poster_write" ON public.opportunities FOR INSERT TO authenticated
  WITH CHECK (posted_by = auth.uid());
CREATE POLICY "opps_poster_update" ON public.opportunities FOR UPDATE TO authenticated
  USING (posted_by = auth.uid()) WITH CHECK (posted_by = auth.uid());
CREATE TRIGGER trg_opportunities_updated BEFORE UPDATE ON public.opportunities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Match scores
CREATE TABLE public.opportunity_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  opportunity_id uuid NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  score integer NOT NULL DEFAULT 0,
  reason text,
  matched_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, opportunity_id)
);
CREATE INDEX opp_matches_user_score_idx ON public.opportunity_matches(user_id, score DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.opportunity_matches TO authenticated;
GRANT ALL ON public.opportunity_matches TO service_role;
ALTER TABLE public.opportunity_matches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "matches_own" ON public.opportunity_matches FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "matches_admin_read" ON public.opportunity_matches FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'));

-- Tracked applications
CREATE TABLE public.opportunity_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  opportunity_id uuid NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  status public.opportunity_app_status NOT NULL DEFAULT 'interested',
  notes text,
  applied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, opportunity_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.opportunity_applications TO authenticated;
GRANT ALL ON public.opportunity_applications TO service_role;
ALTER TABLE public.opportunity_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "opp_apps_own" ON public.opportunity_applications FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "opp_apps_admin_read" ON public.opportunity_applications FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'));
CREATE POLICY "opp_apps_employer_read" ON public.opportunity_applications FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.opportunities o WHERE o.id = opportunity_id AND o.posted_by = auth.uid()));
CREATE TRIGGER trg_opp_apps_updated BEFORE UPDATE ON public.opportunity_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Nexus notifications
CREATE TABLE public.opportunity_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE CASCADE,
  kind text NOT NULL,
  message text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX opp_notifs_user_idx ON public.opportunity_notifications(user_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.opportunity_notifications TO authenticated;
GRANT ALL ON public.opportunity_notifications TO service_role;
ALTER TABLE public.opportunity_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "opp_notifs_own" ON public.opportunity_notifications FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Coach conversations
CREATE TABLE public.coach_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL DEFAULT 'New conversation',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coach_conversations TO authenticated;
GRANT ALL ON public.coach_conversations TO service_role;
ALTER TABLE public.coach_conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "coach_conv_own" ON public.coach_conversations FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE TRIGGER trg_coach_conv_updated BEFORE UPDATE ON public.coach_conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.coach_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.coach_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coach_messages_conv_idx ON public.coach_messages(conversation_id, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coach_messages TO authenticated;
GRANT ALL ON public.coach_messages TO service_role;
ALTER TABLE public.coach_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "coach_msgs_own" ON public.coach_messages FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Gap funding requests
CREATE TABLE public.gap_funding_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  nsfas_award numeric,
  landlord_rate numeric,
  monthly_shortfall numeric NOT NULL,
  months_needed integer NOT NULL DEFAULT 1,
  total_requested numeric NOT NULL,
  reason text,
  status public.gap_funding_status NOT NULL DEFAULT 'submitted',
  reviewed_by uuid,
  reviewed_at timestamptz,
  reviewer_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gap_funding_requests TO authenticated;
GRANT ALL ON public.gap_funding_requests TO service_role;
ALTER TABLE public.gap_funding_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "gap_own_read" ON public.gap_funding_requests FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'));
CREATE POLICY "gap_own_insert" ON public.gap_funding_requests FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "gap_own_update" ON public.gap_funding_requests FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND status IN ('draft','submitted'))
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "gap_admin_all" ON public.gap_funding_requests FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'))
  WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'));
CREATE TRIGGER trg_gap_updated BEFORE UPDATE ON public.gap_funding_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
