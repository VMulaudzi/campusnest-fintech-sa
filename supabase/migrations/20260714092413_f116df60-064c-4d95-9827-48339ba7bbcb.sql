
-- Requirements catalogue
CREATE TABLE public.accreditation_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL,
  code text NOT NULL UNIQUE,
  title text NOT NULL,
  description text,
  requires_document boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_requirements TO authenticated;
GRANT ALL ON public.accreditation_requirements TO service_role;
ALTER TABLE public.accreditation_requirements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth all" ON public.accreditation_requirements FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER trg_req_updated BEFORE UPDATE ON public.accreditation_requirements FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Applications
CREATE TYPE public.accreditation_app_status AS ENUM ('draft','submitted','under_review','inspection_scheduled','accredited','rejected','expired');

CREATE TABLE public.accreditation_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  reference text,
  status public.accreditation_app_status NOT NULL DEFAULT 'draft',
  submitted_at timestamptz,
  decision_at timestamptz,
  valid_from date,
  valid_until date,
  assessor_name text,
  reviewer_notes text,
  rejection_reason text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.accreditation_applications(accommodation_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_applications TO authenticated;
GRANT ALL ON public.accreditation_applications TO service_role;
ALTER TABLE public.accreditation_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth all" ON public.accreditation_applications FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER trg_app_updated BEFORE UPDATE ON public.accreditation_applications FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Checklist items
CREATE TYPE public.accreditation_item_status AS ENUM ('pending','compliant','non_compliant','not_applicable');

CREATE TABLE public.accreditation_checklist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.accreditation_applications(id) ON DELETE CASCADE,
  requirement_id uuid NOT NULL REFERENCES public.accreditation_requirements(id) ON DELETE RESTRICT,
  status public.accreditation_item_status NOT NULL DEFAULT 'pending',
  evidence_note text,
  verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(application_id, requirement_id)
);
CREATE INDEX ON public.accreditation_checklist_items(application_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_checklist_items TO authenticated;
GRANT ALL ON public.accreditation_checklist_items TO service_role;
ALTER TABLE public.accreditation_checklist_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth all" ON public.accreditation_checklist_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER trg_item_updated BEFORE UPDATE ON public.accreditation_checklist_items FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Documents
CREATE TABLE public.accreditation_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.accreditation_applications(id) ON DELETE CASCADE,
  requirement_id uuid REFERENCES public.accreditation_requirements(id) ON DELETE SET NULL,
  title text NOT NULL,
  doc_type text,
  file_url text,
  expires_on date,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.accreditation_documents(application_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_documents TO authenticated;
GRANT ALL ON public.accreditation_documents TO service_role;
ALTER TABLE public.accreditation_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth all" ON public.accreditation_documents FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER trg_doc_updated BEFORE UPDATE ON public.accreditation_documents FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Inspections
CREATE TYPE public.inspection_outcome AS ENUM ('pending','passed','failed','conditional');

CREATE TABLE public.accreditation_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.accreditation_applications(id) ON DELETE CASCADE,
  scheduled_on date NOT NULL,
  inspector_name text,
  outcome public.inspection_outcome NOT NULL DEFAULT 'pending',
  findings text,
  follow_up_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.accreditation_inspections(application_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_inspections TO authenticated;
GRANT ALL ON public.accreditation_inspections TO service_role;
ALTER TABLE public.accreditation_inspections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth all" ON public.accreditation_inspections FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER trg_ins_updated BEFORE UPDATE ON public.accreditation_inspections FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Seed NSFAS requirements
INSERT INTO public.accreditation_requirements (category, code, title, description, requires_document, sort_order) VALUES
('Structural','STR-01','Building structurally sound','Structural engineer certification of the building.', true, 10),
('Structural','STR-02','Zoning compliance','Municipal zoning certificate permitting student accommodation use.', true, 20),
('Structural','STR-03','Occupancy certificate','Valid municipal occupancy certificate.', true, 30),
('Safety','SAF-01','Fire safety certificate','Current fire clearance certificate from local fire department.', true, 40),
('Safety','SAF-02','Fire extinguishers serviced','Serviced extinguishers on every floor within the last 12 months.', true, 50),
('Safety','SAF-03','Emergency evacuation plan','Displayed evacuation plans and marked exits.', false, 60),
('Safety','SAF-04','24/7 security','On-site guarding or monitored access control 24 hours a day.', false, 70),
('Safety','SAF-05','CCTV at entrances/common areas','Functional CCTV at all access points and common areas.', false, 80),
('Health','HLT-01','Health & hygiene certificate','Municipal health certificate.', true, 90),
('Health','HLT-02','Pest control programme','Contracted pest control with service records.', true, 100),
('Health','HLT-03','Waste management','Regular refuse removal and on-site waste storage.', false, 110),
('Health','HLT-04','Ablution ratio compliant','Meets NSFAS toilet/shower-to-student ratios.', false, 120),
('Habitability','HAB-01','Adequate lighting & ventilation','Rooms meet natural light and ventilation minimums.', false, 130),
('Habitability','HAB-02','Furnished per NSFAS spec','Bed, desk, chair, wardrobe per student.', false, 140),
('Habitability','HAB-03','Hot & cold running water','Reliable hot & cold water supply.', false, 150),
('Habitability','HAB-04','Backup power','Generator or inverter covering essential services.', false, 160),
('ICT','ICT-01','Wi-Fi coverage','Free Wi-Fi across all rooms and study areas.', false, 170),
('ICT','ICT-02','Study areas','Dedicated study area with adequate seating.', false, 180),
('Catering','CAT-01','Daily meals (if applicable)','Balanced meal plan where catered.', false, 190),
('Catering','CAT-02','Kitchen facilities (self-catering)','Compliant self-catering kitchen where applicable.', false, 200),
('Transport','TRN-01','Transport service','Scheduled transport to campus where >2km away.', false, 210),
('Management','MGT-01','Resident manager','Full-time resident manager appointed.', false, 220),
('Management','MGT-02','House rules & code of conduct','Signed house rules with each resident.', true, 230),
('Management','MGT-03','Insurance cover','Public liability & buildings insurance.', true, 240),
('Management','MGT-04','Complaints register','Documented complaints and resolution log.', false, 250);
