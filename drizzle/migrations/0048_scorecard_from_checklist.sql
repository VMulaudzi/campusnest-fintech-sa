
CREATE TABLE public.accreditation_area_weights (
  category text PRIMARY KEY,
  label text,
  weight numeric NOT NULL DEFAULT 5 CHECK (weight >= 0 AND weight <= 100),
  is_gate boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 100,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accreditation_area_weights TO authenticated;
GRANT ALL ON public.accreditation_area_weights TO service_role;
ALTER TABLE public.accreditation_area_weights ENABLE ROW LEVEL SECURITY;
CREATE POLICY "signed-in users read area weights" ON public.accreditation_area_weights
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "super admins manage area weights" ON public.accreditation_area_weights
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

INSERT INTO public.accreditation_area_weights (category, label, weight, is_gate, sort_order) VALUES
  ('Building Compliance', 'Building Compliance', 0, true, 1),
  ('Safety', 'Safety & security', 20, false, 2),
  ('Facility ratios (NSFAS)', 'Facility ratios (NSFAS)', 20, false, 3),
  ('Room compliance', 'Room compliance', 15, false, 4),
  ('Habitability', 'Habitability', 10, false, 5),
  ('Health', 'Health', 10, false, 6),
  ('ICT', 'ICT', 10, false, 7),
  ('Management', 'Management', 5, false, 8),
  ('Catering', 'Catering', 5, false, 9),
  ('Transport', 'Transport', 5, false, 10)
ON CONFLICT (category) DO NOTHING;

ALTER TABLE public.accreditation_remediation_items
  ADD COLUMN IF NOT EXISTS requirement_id uuid REFERENCES public.accreditation_requirements(id) ON DELETE SET NULL;

-- Mandatory items now come only from the checklist (the old manual score card is retired).
CREATE OR REPLACE FUNCTION public.accreditation_missing_mandatory(_application_id uuid)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(r.title ORDER BY r.title), '{}')
    FROM public.accreditation_checklist_items i
    JOIN public.accreditation_requirements r ON r.id = i.requirement_id AND r.is_mandatory
   WHERE i.application_id = _application_id
     AND (i.status::text <> 'compliant'
          OR NOT EXISTS (SELECT 1 FROM public.accreditation_documents d
                          WHERE d.application_id = i.application_id AND d.requirement_id = i.requirement_id))
$$;

-- Score card = checklist. Each area scores items met / items that apply (N/A removed, Pending earns nothing yet).
CREATE OR REPLACE FUNCTION public.compute_accreditation_score(_application_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _pass numeric; _cond numeric;
  _weighted_sum numeric := 0; _weight_total numeric := 0; _total numeric := 0;
  _sections jsonb := '[]'::jsonb;
  _mandatory_incomplete boolean;
  _status text; _stars smallint; _s record; _pct numeric; _applicable integer;
BEGIN
  SELECT coalesce(sc.pass_threshold, 80), coalesce(sc.conditional_threshold, 60)
    INTO _pass, _cond
    FROM public.accreditation_applications a
    LEFT JOIN public.accreditation_scorecards sc ON sc.id = a.scorecard_id
   WHERE a.id = _application_id;
  IF NOT FOUND THEN RETURN; END IF;

  _mandatory_incomplete := coalesce(array_length(public.accreditation_missing_mandatory(_application_id), 1), 0) > 0;

  FOR _s IN
    SELECT r.category,
           coalesce(max(w.label), r.category) AS label,
           coalesce(max(w.weight), 5) AS weight,
           coalesce(bool_or(w.is_gate), false) AS is_gate,
           coalesce(min(w.sort_order), 100) AS sort_order,
           count(*) FILTER (WHERE i.status::text = 'compliant') AS met,
           count(*) FILTER (WHERE i.status::text = 'non_compliant') AS not_met,
           count(*) FILTER (WHERE i.status::text = 'pending') AS pending,
           count(*) FILTER (WHERE i.status::text = 'not_applicable') AS na,
           count(*) AS total
      FROM public.accreditation_checklist_items i
      JOIN public.accreditation_requirements r ON r.id = i.requirement_id
      LEFT JOIN public.accreditation_area_weights w ON w.category = r.category
     WHERE i.application_id = _application_id
     GROUP BY r.category
     ORDER BY 5, 1
  LOOP
    _applicable := _s.total - _s.na;
    _pct := CASE WHEN _applicable > 0 THEN round((_s.met::numeric / _applicable) * 100, 2) ELSE 0 END;
    IF NOT _s.is_gate AND _s.weight > 0 AND _applicable > 0 THEN
      _weighted_sum := _weighted_sum + _pct * _s.weight;
      _weight_total := _weight_total + _s.weight;
    END IF;
    _sections := _sections || jsonb_build_object(
      'code', _s.category, 'name', _s.label, 'weight', _s.weight, 'is_mandatory', _s.is_gate,
      'scored', _s.met, 'max', _applicable, 'percent', _pct,
      'criteria_scored', _s.total - _s.pending, 'criteria_total', _s.total,
      'met', _s.met, 'not_met', _s.not_met, 'pending', _s.pending, 'na', _s.na
    );
  END LOOP;

  IF _weight_total > 0 THEN _total := _weighted_sum / _weight_total; END IF;

  IF _mandatory_incomplete THEN _status := 'reject';
  ELSIF _total >= _pass THEN _status := 'accredit';
  ELSIF _total >= _cond THEN _status := 'conditional';
  ELSE _status := 'reject'; END IF;

  _stars := CASE WHEN _status = 'accredit' THEN 3 WHEN _status = 'conditional' THEN 2 ELSE NULL END;

  UPDATE public.accreditation_applications
     SET total_score = round(_total, 2),
         section_scores = _sections,
         pass_status = _status,
         has_critical_failure = _mandatory_incomplete,
         star_rating = _stars,
         score_computed_at = now()
   WHERE id = _application_id;
END $$;

CREATE OR REPLACE FUNCTION public.tg_checklist_recompute_score()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.compute_accreditation_score(OLD.application_id);
  ELSE
    PERFORM public.compute_accreditation_score(NEW.application_id);
    IF TG_OP = 'UPDATE' AND OLD.application_id IS DISTINCT FROM NEW.application_id THEN
      PERFORM public.compute_accreditation_score(OLD.application_id);
    END IF;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_checklist_recompute_score
  AFTER INSERT OR UPDATE OR DELETE ON public.accreditation_checklist_items
  FOR EACH ROW EXECUTE FUNCTION public.tg_checklist_recompute_score();

CREATE OR REPLACE FUNCTION public.tg_evidence_recompute_score()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.application_id IS NOT NULL AND OLD.requirement_id IS NOT NULL THEN
    PERFORM public.compute_accreditation_score(OLD.application_id);
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.application_id IS NOT NULL AND NEW.requirement_id IS NOT NULL THEN
    PERFORM public.compute_accreditation_score(NEW.application_id);
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_evidence_recompute_score
  AFTER INSERT OR UPDATE OF application_id, requirement_id OR DELETE ON public.accreditation_documents
  FOR EACH ROW EXECUTE FUNCTION public.tg_evidence_recompute_score();

-- Changing area weights recalculates accreditations not yet decided (decided results stay as decided).
CREATE OR REPLACE FUNCTION public.tg_area_weights_recompute()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
  FOR _id IN SELECT id FROM public.accreditation_applications
              WHERE status::text NOT IN ('accredited', 'rejected', 'expired') LOOP
    PERFORM public.compute_accreditation_score(_id);
  END LOOP;
  RETURN NULL;
END $$;

CREATE TRIGGER trg_area_weights_recompute
  AFTER INSERT OR UPDATE OR DELETE ON public.accreditation_area_weights
  FOR EACH STATEMENT EXECUTE FUNCTION public.tg_area_weights_recompute();

-- Remediation lists the checklist items not met.
CREATE OR REPLACE FUNCTION public.open_remediation_plan(_application_id uuid, _resubmission_date date, _summary text DEFAULT NULL::text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _rem_id uuid; _pass_status text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT pass_status INTO _pass_status FROM public.accreditation_applications WHERE id = _application_id;
  IF _pass_status IS NULL THEN RAISE EXCEPTION 'Application not found'; END IF;

  INSERT INTO public.accreditation_remediations (application_id, resubmission_date, summary, created_by)
  VALUES (_application_id, _resubmission_date, _summary, auth.uid())
  ON CONFLICT (application_id) DO UPDATE
    SET resubmission_date = EXCLUDED.resubmission_date,
        summary = COALESCE(EXCLUDED.summary, accreditation_remediations.summary),
        status = CASE WHEN accreditation_remediations.status = 'closed' THEN 'open' ELSE accreditation_remediations.status END
  RETURNING id INTO _rem_id;

  INSERT INTO public.accreditation_remediation_items
    (remediation_id, requirement_id, title, description, is_critical, original_score, max_score, sort_order)
  SELECT _rem_id, r.id, coalesce(r.code || ' — ', '') || r.title, r.description, r.is_mandatory,
         CASE WHEN i.status::text = 'non_compliant' THEN 0 END, 1,
         coalesce(w.sort_order, 100) * 1000 + coalesce(r.sort_order, 0)
    FROM public.accreditation_checklist_items i
    JOIN public.accreditation_requirements r ON r.id = i.requirement_id
    LEFT JOIN public.accreditation_area_weights w ON w.category = r.category
   WHERE i.application_id = _application_id
     AND i.status::text IN ('non_compliant', 'pending')
     AND NOT EXISTS (SELECT 1 FROM public.accreditation_remediation_items x
                      WHERE x.remediation_id = _rem_id AND x.requirement_id = r.id);
  RETURN _rem_id;
END $$;

-- Retire manual scoring: nobody can type a score any more.
DROP TRIGGER IF EXISTS applications_seed_scores ON public.accreditation_applications;
DROP TRIGGER IF EXISTS scores_recompute ON public.accreditation_scores;
DROP POLICY IF EXISTS "uni staff score linked accreditations" ON public.accreditation_scores;
DROP POLICY IF EXISTS accreditation_scores_admin_update ON public.accreditation_scores;
DROP POLICY IF EXISTS accreditation_scores_admin_write ON public.accreditation_scores;
DROP POLICY IF EXISTS accreditation_scores_admin_delete ON public.accreditation_scores;
REVOKE INSERT, UPDATE, DELETE ON public.accreditation_scores FROM authenticated, anon;
COMMENT ON TABLE public.accreditation_scores IS 'DEPRECATED: the score card is calculated from accreditation_checklist_items by compute_accreditation_score(); manual scores are kept only as history.';
COMMENT ON TABLE public.accreditation_scorecard_criteria IS 'DEPRECATED: scoring comes from the checklist (accreditation_requirements) weighted by accreditation_area_weights.';
COMMENT ON TABLE public.accreditation_scorecard_sections IS 'DEPRECATED: score card areas are the checklist categories in accreditation_area_weights.';

-- Recalculate every accreditation from its checklist once.
SELECT public.compute_accreditation_score(id) FROM public.accreditation_applications;
