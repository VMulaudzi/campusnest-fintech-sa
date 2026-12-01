-- ================================================================
-- ACCREDITATION SCORING ENGINE (retry)
-- ================================================================

CREATE TABLE public.accreditation_scorecards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  version text NOT NULL DEFAULT 'v1',
  description text,
  pass_threshold numeric NOT NULL DEFAULT 80,
  conditional_threshold numeric NOT NULL DEFAULT 60,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name, version)
);
GRANT SELECT ON public.accreditation_scorecards TO authenticated;
GRANT ALL ON public.accreditation_scorecards TO service_role;
ALTER TABLE public.accreditation_scorecards ENABLE ROW LEVEL SECURITY;
CREATE POLICY "scorecards readable by authed" ON public.accreditation_scorecards
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "scorecards managed by super_admin" ON public.accreditation_scorecards
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));
CREATE TRIGGER scorecards_set_updated_at BEFORE UPDATE ON public.accreditation_scorecards
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

CREATE TABLE public.accreditation_scorecard_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scorecard_id uuid NOT NULL REFERENCES public.accreditation_scorecards(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  description text,
  weight numeric NOT NULL DEFAULT 0,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scorecard_id, code)
);
GRANT SELECT ON public.accreditation_scorecard_sections TO authenticated;
GRANT ALL ON public.accreditation_scorecard_sections TO service_role;
ALTER TABLE public.accreditation_scorecard_sections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "sections readable by authed" ON public.accreditation_scorecard_sections
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "sections managed by super_admin" ON public.accreditation_scorecard_sections
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE TABLE public.accreditation_scorecard_criteria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id uuid NOT NULL REFERENCES public.accreditation_scorecard_sections(id) ON DELETE CASCADE,
  code text NOT NULL,
  title text NOT NULL,
  description text,
  max_score numeric NOT NULL DEFAULT 5,
  is_critical boolean NOT NULL DEFAULT false,
  requires_evidence boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (section_id, code)
);
GRANT SELECT ON public.accreditation_scorecard_criteria TO authenticated;
GRANT ALL ON public.accreditation_scorecard_criteria TO service_role;
ALTER TABLE public.accreditation_scorecard_criteria ENABLE ROW LEVEL SECURITY;
CREATE POLICY "criteria readable by authed" ON public.accreditation_scorecard_criteria
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "criteria managed by super_admin" ON public.accreditation_scorecard_criteria
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

ALTER TABLE public.accreditation_applications
  ADD COLUMN scorecard_id uuid REFERENCES public.accreditation_scorecards(id) ON DELETE SET NULL,
  ADD COLUMN total_score numeric,
  ADD COLUMN section_scores jsonb,
  ADD COLUMN pass_status text,
  ADD COLUMN has_critical_failure boolean NOT NULL DEFAULT false,
  ADD COLUMN score_computed_at timestamptz;

CREATE TABLE public.accreditation_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.accreditation_applications(id) ON DELETE CASCADE,
  criterion_id uuid NOT NULL REFERENCES public.accreditation_scorecard_criteria(id) ON DELETE CASCADE,
  score numeric,
  is_not_applicable boolean NOT NULL DEFAULT false,
  evidence_note text,
  inspector_name text,
  scored_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (application_id, criterion_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_scores TO authenticated;
GRANT ALL ON public.accreditation_scores TO service_role;
ALTER TABLE public.accreditation_scores ENABLE ROW LEVEL SECURITY;
CREATE POLICY "scores readable by authed" ON public.accreditation_scores
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "scores writable by authed" ON public.accreditation_scores
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER scores_set_updated_at BEFORE UPDATE ON public.accreditation_scores
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE INDEX accreditation_scores_app_idx ON public.accreditation_scores(application_id);

CREATE OR REPLACE FUNCTION public.compute_accreditation_score(_application_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _scorecard_id uuid;
  _pass_threshold numeric;
  _conditional_threshold numeric;
  _weighted_total numeric := 0;
  _sections jsonb := '[]'::jsonb;
  _critical_fail boolean := false;
  _final_status text;
  _section record;
  _pct numeric;
BEGIN
  SELECT a.scorecard_id, sc.pass_threshold, sc.conditional_threshold
    INTO _scorecard_id, _pass_threshold, _conditional_threshold
  FROM public.accreditation_applications a
  LEFT JOIN public.accreditation_scorecards sc ON sc.id = a.scorecard_id
  WHERE a.id = _application_id;

  IF _scorecard_id IS NULL THEN RETURN; END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.accreditation_scores s
    JOIN public.accreditation_scorecard_criteria c ON c.id = s.criterion_id
    WHERE s.application_id = _application_id
      AND c.is_critical = true
      AND s.is_not_applicable = false
      AND s.score IS NOT NULL AND s.score = 0
  ) INTO _critical_fail;

  FOR _section IN
    SELECT
      sec.code, sec.name, sec.weight, sec.sort_order,
      COALESCE(SUM(CASE WHEN s.is_not_applicable = false AND s.score IS NOT NULL THEN s.score END), 0) AS scored,
      COALESCE(SUM(CASE WHEN s.is_not_applicable = false AND s.score IS NOT NULL THEN c.max_score END), 0) AS max_possible,
      COUNT(c.id) AS total_criteria,
      COUNT(CASE WHEN s.score IS NOT NULL OR s.is_not_applicable = true THEN 1 END) AS scored_count
    FROM public.accreditation_scorecard_sections sec
    JOIN public.accreditation_scorecard_criteria c ON c.section_id = sec.id
    LEFT JOIN public.accreditation_scores s
      ON s.criterion_id = c.id AND s.application_id = _application_id
    WHERE sec.scorecard_id = _scorecard_id
    GROUP BY sec.code, sec.name, sec.weight, sec.sort_order
    ORDER BY sec.sort_order
  LOOP
    _pct := CASE WHEN _section.max_possible > 0
                 THEN ROUND((_section.scored / _section.max_possible) * 100, 2)
                 ELSE 0 END;
    _weighted_total := _weighted_total + (_pct * _section.weight / 100);
    _sections := _sections || jsonb_build_object(
      'code', _section.code, 'name', _section.name, 'weight', _section.weight,
      'scored', _section.scored, 'max', _section.max_possible, 'percent', _pct,
      'criteria_scored', _section.scored_count, 'criteria_total', _section.total_criteria
    );
  END LOOP;

  IF _critical_fail THEN _final_status := 'reject';
  ELSIF _weighted_total >= _pass_threshold THEN _final_status := 'accredit';
  ELSIF _weighted_total >= _conditional_threshold THEN _final_status := 'conditional';
  ELSE _final_status := 'reject'; END IF;

  UPDATE public.accreditation_applications
  SET total_score = ROUND(_weighted_total, 2),
      section_scores = _sections,
      pass_status = _final_status,
      has_critical_failure = _critical_fail,
      score_computed_at = now()
  WHERE id = _application_id;
END; $$;

CREATE OR REPLACE FUNCTION public.tg_recompute_score()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.compute_accreditation_score(OLD.application_id);
    RETURN OLD;
  ELSE
    PERFORM public.compute_accreditation_score(NEW.application_id);
    RETURN NEW;
  END IF;
END; $$;
CREATE TRIGGER scores_recompute AFTER INSERT OR UPDATE OR DELETE ON public.accreditation_scores
FOR EACH ROW EXECUTE FUNCTION public.tg_recompute_score();

CREATE OR REPLACE FUNCTION public.tg_attach_scorecard_before_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _sc_id uuid;
BEGIN
  IF NEW.scorecard_id IS NULL THEN
    SELECT id INTO _sc_id FROM public.accreditation_scorecards
    WHERE is_active = true ORDER BY created_at DESC LIMIT 1;
    IF _sc_id IS NOT NULL THEN NEW.scorecard_id := _sc_id; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER applications_attach_scorecard BEFORE INSERT ON public.accreditation_applications
FOR EACH ROW EXECUTE FUNCTION public.tg_attach_scorecard_before_insert();

CREATE OR REPLACE FUNCTION public.tg_seed_scores_after_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.scorecard_id IS NOT NULL THEN
    INSERT INTO public.accreditation_scores (application_id, criterion_id)
    SELECT NEW.id, c.id FROM public.accreditation_scorecard_criteria c
    JOIN public.accreditation_scorecard_sections sec ON sec.id = c.section_id
    WHERE sec.scorecard_id = NEW.scorecard_id
    ON CONFLICT (application_id, criterion_id) DO NOTHING;
    PERFORM public.compute_accreditation_score(NEW.id);
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER applications_seed_scores AFTER INSERT ON public.accreditation_applications
FOR EACH ROW EXECUTE FUNCTION public.tg_seed_scores_after_insert();

-- SEED
DO $$
DECLARE
  _sc uuid;
  _s1 uuid; _s2 uuid; _s3 uuid; _s4 uuid; _s5 uuid; _s6 uuid; _s7 uuid;
BEGIN
  INSERT INTO public.accreditation_scorecards (name, version, description, pass_threshold, conditional_threshold)
  VALUES ('NSFAS Residence Accreditation', '2026',
    'Fulo standard NSFAS-aligned accreditation scorecard. Weighted across seven categories. Critical items auto-fail the property.',
    80, 60)
  RETURNING id INTO _sc;

  INSERT INTO public.accreditation_scorecard_sections (scorecard_id, code, name, weight, sort_order, description) VALUES
    (_sc, 'STRUCT', 'Structural & Habitability', 20, 1, 'Building integrity, room size, ventilation, lighting.'),
    (_sc, 'HEALTH', 'Health & Hygiene', 15, 2, 'Ablutions, water, waste, kitchen sanitation.'),
    (_sc, 'SAFETY', 'Safety & Security', 25, 3, 'Fire, emergency, access control, 24/7 security.'),
    (_sc, 'ICT',    'ICT & Study Environment', 10, 4, 'WiFi, study areas, desks, backup power.'),
    (_sc, 'CATER',  'Catering & Nutrition', 10, 5, 'Where meals are provided.'),
    (_sc, 'TRANSP', 'Transport', 5, 6, 'Shuttle / campus transport if applicable.'),
    (_sc, 'MGMT',   'Management & Administration', 15, 7, 'Lease, house rules, staff, records.');

  SELECT id INTO _s1 FROM public.accreditation_scorecard_sections WHERE scorecard_id=_sc AND code='STRUCT';
  SELECT id INTO _s2 FROM public.accreditation_scorecard_sections WHERE scorecard_id=_sc AND code='HEALTH';
  SELECT id INTO _s3 FROM public.accreditation_scorecard_sections WHERE scorecard_id=_sc AND code='SAFETY';
  SELECT id INTO _s4 FROM public.accreditation_scorecard_sections WHERE scorecard_id=_sc AND code='ICT';
  SELECT id INTO _s5 FROM public.accreditation_scorecard_sections WHERE scorecard_id=_sc AND code='CATER';
  SELECT id INTO _s6 FROM public.accreditation_scorecard_sections WHERE scorecard_id=_sc AND code='TRANSP';
  SELECT id INTO _s7 FROM public.accreditation_scorecard_sections WHERE scorecard_id=_sc AND code='MGMT';

  INSERT INTO public.accreditation_scorecard_criteria (section_id, code, title, description, is_critical, requires_evidence, sort_order) VALUES
    (_s1, 'ST-01', 'Building structural integrity', 'No structural defects, cracks, or unsafe conditions. Occupancy certificate on file.', true, true, 1),
    (_s1, 'ST-02', 'Room size meets NSFAS minimum', 'Single room ≥ 6.5 m², shared ≥ 4.5 m² per student.', true, false, 2),
    (_s1, 'ST-03', 'Adequate natural light and ventilation', 'Windows in every bedroom; cross-ventilation.', false, false, 3),
    (_s1, 'ST-04', 'Weatherproofing (roof, doors, windows)', 'No leaks; doors and windows lock and seal.', false, false, 4),
    (_s1, 'ST-05', 'Approved municipal zoning for student housing', 'Zoning certificate on file.', true, true, 5),
    (_s1, 'ST-06', 'Bed, desk, chair, wardrobe per student', 'Standard furniture pack complete and in good condition.', false, false, 6),

    (_s2, 'HE-01', 'Toilets ratio ≤ 1:6 students', 'NSFAS ratio compliance.', true, false, 1),
    (_s2, 'HE-02', 'Showers ratio ≤ 1:6 students', 'NSFAS ratio compliance.', true, false, 2),
    (_s2, 'HE-03', 'Reliable potable water supply', 'Continuous cold and hot water.', true, false, 3),
    (_s2, 'HE-04', 'Waste removal and cleaning schedule', 'Weekly refuse collection; daily common-area cleaning.', false, true, 4),
    (_s2, 'HE-05', 'Kitchen / food-prep hygiene', 'Where self-catering: surfaces, appliances, and pest control adequate.', false, false, 5),

    (_s3, 'SA-01', 'Valid fire safety certificate', 'Current certificate from local fire authority.', true, true, 1),
    (_s3, 'SA-02', 'Fire extinguishers, hose reels, smoke detectors', 'Serviced within 12 months; positioned per floor plan.', true, true, 2),
    (_s3, 'SA-03', 'Marked emergency exits and evacuation plan', 'Signage, exit lighting, no obstructions.', true, false, 3),
    (_s3, 'SA-04', '24/7 on-site security or manned access control', 'Guard roster or access system.', true, true, 4),
    (_s3, 'SA-05', 'CCTV in common areas and entrances', 'Working cameras; 14-day retention.', false, false, 5),
    (_s3, 'SA-06', 'Perimeter fencing and controlled access', 'Fence intact; gates lockable.', false, false, 6),
    (_s3, 'SA-07', 'First-aid kit and trained first-aider on site', 'Stocked kit; trained staff.', false, true, 7),

    (_s4, 'IC-01', 'WiFi coverage in bedrooms and study areas', 'Minimum 10 Mbps per student.', false, false, 1),
    (_s4, 'IC-02', 'Dedicated study rooms', 'At least 1 seat per 4 students.', false, false, 2),
    (_s4, 'IC-03', 'Backup power (generator / inverter / UPS)', 'Loadshedding coverage for common areas and WiFi.', false, false, 3),
    (_s4, 'IC-04', 'Printing / scanning facilities available', 'On-site or within walking distance.', false, false, 4),

    (_s5, 'CA-01', 'Registered food-service licence', 'Municipal certificate of acceptability.', true, true, 1),
    (_s5, 'CA-02', 'Menu meets NSFAS nutrition standards', 'Three balanced meals per day.', false, true, 2),
    (_s5, 'CA-03', 'Dining hall capacity and hygiene', 'Seating for ≥ 40% of residents; daily cleaning.', false, false, 3),
    (_s5, 'CA-04', 'Special dietary accommodation', 'Halal / vegetarian / medical diets catered.', false, false, 4),

    (_s6, 'TR-01', 'Shuttle service if > 2 km from campus', 'Scheduled shuttle covering academic hours.', false, false, 1),
    (_s6, 'TR-02', 'Vehicles licensed and roadworthy', 'PDP drivers; current roadworthy certificates.', true, true, 2),

    (_s7, 'MG-01', 'Signed lease agreements per student', 'Standard NSFAS-compliant lease template.', true, true, 1),
    (_s7, 'MG-02', 'Written house rules issued to residents', 'Posted on-site and in resident handbook.', false, true, 2),
    (_s7, 'MG-03', 'On-site or reachable residence manager', 'Named responsible person available 24/7.', true, false, 3),
    (_s7, 'MG-04', 'Complaint and maintenance log maintained', 'Digital or physical log with response times.', false, false, 4),
    (_s7, 'MG-05', 'Compliant asset register per room', 'Signed at intake and exit.', false, true, 5);
END $$;

-- Backfill for existing applications
DO $$
DECLARE
  _sc uuid;
  _app record;
BEGIN
  SELECT id INTO _sc FROM public.accreditation_scorecards WHERE is_active = true ORDER BY created_at DESC LIMIT 1;
  IF _sc IS NULL THEN RETURN; END IF;
  FOR _app IN SELECT id FROM public.accreditation_applications WHERE scorecard_id IS NULL LOOP
    UPDATE public.accreditation_applications SET scorecard_id = _sc WHERE id = _app.id;
    INSERT INTO public.accreditation_scores (application_id, criterion_id)
    SELECT _app.id, c.id FROM public.accreditation_scorecard_criteria c
    JOIN public.accreditation_scorecard_sections sec ON sec.id = c.section_id
    WHERE sec.scorecard_id = _sc
    ON CONFLICT (application_id, criterion_id) DO NOTHING;
    PERFORM public.compute_accreditation_score(_app.id);
  END LOOP;
END $$;
