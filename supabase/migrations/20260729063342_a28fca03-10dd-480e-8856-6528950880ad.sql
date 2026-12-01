-- 1. Fix signup: profiles missing columns used by handle_new_user()
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS organization_name text,
  ADD COLUMN IF NOT EXISTS role_requested text;

-- 2. Employer role
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'employer';

-- 3. Student profile additions
ALTER TABLE public.student_profiles
  ADD COLUMN IF NOT EXISTS cv_text text,
  ADD COLUMN IF NOT EXISTS cv_parsed_at timestamptz,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS sms_opt_in boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in boolean NOT NULL DEFAULT true;

-- 4. Opportunity sources (live scraping)
CREATE TABLE IF NOT EXISTS public.opportunity_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  url text NOT NULL,
  default_type text NOT NULL DEFAULT 'bursary',
  is_active boolean NOT NULL DEFAULT true,
  last_scraped_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.opportunity_sources TO authenticated;
GRANT ALL ON public.opportunity_sources TO service_role;
ALTER TABLE public.opportunity_sources ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "nexus admins manage sources" ON public.opportunity_sources;
CREATE POLICY "nexus admins manage sources" ON public.opportunity_sources
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'))
  WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'));

CREATE TABLE IF NOT EXISTS public.opportunity_scrape_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid REFERENCES public.opportunity_sources(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'running',
  found_count integer NOT NULL DEFAULT 0,
  created_count integer NOT NULL DEFAULT 0,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.opportunity_scrape_runs TO authenticated;
GRANT ALL ON public.opportunity_scrape_runs TO service_role;
ALTER TABLE public.opportunity_scrape_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "nexus admins manage scrape runs" ON public.opportunity_scrape_runs;
CREATE POLICY "nexus admins manage scrape runs" ON public.opportunity_scrape_runs
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'))
  WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer'));

-- 5. Outbound message log (SMS / WhatsApp / email)
CREATE TABLE IF NOT EXISTS public.message_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  channel text NOT NULL,
  recipient text NOT NULL,
  subject text,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  provider_ref text,
  error text,
  context text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.message_log TO authenticated;
GRANT ALL ON public.message_log TO service_role;
ALTER TABLE public.message_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own messages visible" ON public.message_log;
CREATE POLICY "own messages visible" ON public.message_log
  FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "admins manage messages" ON public.message_log;
CREATE POLICY "admins manage messages" ON public.message_log
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer') OR public.has_role(auth.uid(),'manager'))
  WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'finance_officer') OR public.has_role(auth.uid(),'manager'));

-- 6. updated_at triggers
CREATE TRIGGER trg_opportunity_sources_updated BEFORE UPDATE ON public.opportunity_sources
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_opportunity_scrape_runs_updated BEFORE UPDATE ON public.opportunity_scrape_runs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_message_log_updated BEFORE UPDATE ON public.message_log
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 7. Seed a few well-known South African opportunity sources
INSERT INTO public.opportunity_sources (name, url, default_type) VALUES
  ('Zabursaries', 'https://www.zabursaries.co.za/', 'bursary'),
  ('Bursaries South Africa', 'https://www.bursaries-southafrica.co.za/', 'bursary'),
  ('SA Youth', 'https://www.sayouth.mobi/', 'learnership'),
  ('Careers24 Graduate Jobs', 'https://www.careers24.com/jobs/kw-graduate/', 'graduate_programme')
ON CONFLICT DO NOTHING;