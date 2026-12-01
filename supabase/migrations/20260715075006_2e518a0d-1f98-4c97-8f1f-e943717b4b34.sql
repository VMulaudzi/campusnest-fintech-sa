
-- Deactivate old templates
UPDATE public.accreditation_scorecards SET is_active = false;

-- Create the new Fulo scorecard
WITH sc AS (
  INSERT INTO public.accreditation_scorecards (name, version, description, pass_threshold, conditional_threshold, is_active)
  VALUES ('Fulo NSFAS Residence Accreditation', 'v2',
          'Official Fulo NSFAS residence accreditation scoring sheet. Total 100 points across 5 scored categories plus 5 critical pass/fail items.',
          85, 70, true)
  RETURNING id
),
secs AS (
  INSERT INTO public.accreditation_scorecard_sections (scorecard_id, code, name, description, weight, sort_order)
  SELECT sc.id, s.code, s.name, s.description, s.weight, s.sort_order FROM sc, (VALUES
    ('building',  'Building Compliance',       'Statutory building compliance and structural integrity.', 30, 1),
    ('health',    'Health & Safety',           'Fire, security and environmental safety controls.',       25, 2),
    ('habit',     'Habitability Standards',    'Room, bathroom, kitchen and furniture standards.',        25, 3),
    ('ops',       'Operational Quality',       'Day-to-day service quality and facilities.',              10, 4),
    ('admin',     'Administration & Documentation', 'Corporate, tax and ownership documentation.',        10, 5),
    ('critical',  'Critical Compliance (Pass/Fail)', 'Non-scored certificates. A zero on any item triggers automatic rejection.', 0, 6)
  ) AS s(code,name,description,weight,sort_order)
  RETURNING id, code
)
INSERT INTO public.accreditation_scorecard_criteria
  (section_id, code, title, description, max_score, is_critical, requires_evidence, sort_order)
SELECT secs.id, c.code, c.title, c.description, c.max_score, c.is_critical, c.requires_evidence, c.sort_order
FROM secs
JOIN (VALUES
  -- Building Compliance (30)
  ('building','BC01','Approved Building Plans','Municipal-approved building plans on file.',10,true,true,1),
  ('building','BC02','Occupancy Certificate','Valid municipal occupancy certificate.',10,true,true,2),
  ('building','BC03','Zoning Compliance','Zoning permits student accommodation use.',5,true,true,3),
  ('building','BC04','Structural Integrity','Structure assessed sound; no material defects.',5,false,true,4),
  -- Health & Safety (25)
  ('health','HS01','Fire Extinguishers','Serviced fire extinguishers at required locations.',5,false,true,1),
  ('health','HS02','Emergency Exits & Signage','Clear, unobstructed exits with compliant signage.',5,false,true,2),
  ('health','HS03','Fire Detection / Alarms','Working smoke/heat detectors and audible alarms.',5,false,true,3),
  ('health','HS04','Security & Access Control','24/7 controlled access, monitored perimeter.',5,false,true,4),
  ('health','HS05','Ventilation & Lighting','Adequate natural/mechanical ventilation and lighting.',5,false,true,5),
  -- Habitability (25)
  ('habit','HB01','Room Size Compliance','Room floor area meets minimum standard per bed.',8,false,true,1),
  ('habit','HB02','Occupancy Per Room','Beds per room within allowed limit.',5,false,false,2),
  ('habit','HB03','Bathroom-to-Student Ratio','Bathroom fixtures meet required ratio.',5,false,false,3),
  ('habit','HB04','Kitchen Standards','Kitchen equipment, hygiene and capacity.',4,false,true,4),
  ('habit','HB05','Furniture','Bed, desk, chair, wardrobe per student in good condition.',3,false,true,5),
  -- Operational Quality (10)
  ('ops','OP01','Cleanliness','General cleanliness of communal and private areas.',3,false,true,1),
  ('ops','OP02','Waste Management','Waste collection, recycling and hygiene.',2,false,false,2),
  ('ops','OP03','Wi-Fi Quality','Reliable Wi-Fi coverage and throughput.',2,false,false,3),
  ('ops','OP04','Laundry Facilities','Functional laundry access on-site or nearby.',2,false,false,4),
  ('ops','OP05','Maintenance Responsiveness','Documented turnaround on maintenance requests.',1,false,false,5),
  -- Administration (10)
  ('admin','AD01','CIPC Registration','Active CIPC company registration.',3,false,true,1),
  ('admin','AD02','Tax Clearance Certificate','Valid SARS tax clearance / pin.',3,false,true,2),
  ('admin','AD03','Proof of Ownership','Title deed or lease authorising sub-letting.',2,false,true,3),
  ('admin','AD04','Lease Compliance','Student lease template meets NSFAS requirements.',2,false,true,4),
  -- Critical pass/fail extras (weight 0 section, score 0/1)
  ('critical','CR01','Electrical CoC','Valid electrical Certificate of Compliance.',1,true,true,1),
  ('critical','CR02','Fire Certificate','Fire certificate meeting SANS standards.',1,true,true,2)
) AS c(section_code,code,title,description,max_score,is_critical,requires_evidence,sort_order)
  ON secs.code = c.section_code;

-- Point existing applications at the new active scorecard and seed empty scores
DO $$
DECLARE _sc uuid; _app record;
BEGIN
  SELECT id INTO _sc FROM public.accreditation_scorecards WHERE is_active = true LIMIT 1;
  IF _sc IS NULL THEN RETURN; END IF;

  UPDATE public.accreditation_applications SET scorecard_id = _sc;

  FOR _app IN SELECT id FROM public.accreditation_applications LOOP
    DELETE FROM public.accreditation_scores WHERE application_id = _app.id;
    INSERT INTO public.accreditation_scores (application_id, criterion_id)
    SELECT _app.id, c.id
    FROM public.accreditation_scorecard_criteria c
    JOIN public.accreditation_scorecard_sections s ON s.id = c.section_id
    WHERE s.scorecard_id = _sc;
    PERFORM public.compute_accreditation_score(_app.id);
  END LOOP;
END $$;
