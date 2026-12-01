ALTER TABLE public.accreditation_scorecard_criteria
  ADD COLUMN IF NOT EXISTS is_mandatory boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.accreditation_scorecard_criteria.is_mandatory IS
  'Mandatory certificate (e.g. CoC, COO, Fire): cannot be N/A; missing or unscored blocks accreditation.';

ALTER TABLE public.accreditation_documents
  ADD COLUMN IF NOT EXISTS criterion_id uuid
  REFERENCES public.accreditation_scorecard_criteria(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS accreditation_documents_criterion_idx
  ON public.accreditation_documents(application_id, criterion_id);

CREATE OR REPLACE FUNCTION public.compute_accreditation_score(_application_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _scorecard_id uuid;
  _pass_threshold numeric;
  _conditional_threshold numeric;
  _weighted_sum numeric := 0;
  _weight_total numeric := 0;
  _weighted_total numeric := 0;
  _sections jsonb := '[]'::jsonb;
  _critical_fail boolean := false;
  _mandatory_incomplete boolean := false;
  _final_status text;
  _stars smallint;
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

  SELECT EXISTS (
    SELECT 1
    FROM public.accreditation_scorecard_sections sec
    JOIN public.accreditation_scorecard_criteria c ON c.section_id = sec.id
    LEFT JOIN public.accreditation_scores s
      ON s.criterion_id = c.id AND s.application_id = _application_id
    WHERE sec.scorecard_id = _scorecard_id
      AND (
        (sec.is_mandatory = true
          AND (s.id IS NULL OR (s.score IS NULL AND s.is_not_applicable = false)))
        OR
        (c.is_mandatory = true
          AND (s.id IS NULL OR s.is_not_applicable = true OR s.score IS NULL OR s.score <= 0))
      )
  ) INTO _mandatory_incomplete;

  FOR _section IN
    SELECT
      sec.code, sec.name, sec.weight, sec.sort_order, sec.is_mandatory,
      COALESCE(SUM(CASE WHEN s.is_not_applicable = false AND s.score IS NOT NULL THEN s.score END), 0) AS scored,
      COALESCE(SUM(CASE WHEN s.is_not_applicable = false AND s.score IS NOT NULL THEN c.max_score END), 0) AS max_possible,
      COUNT(c.id) AS total_criteria,
      COUNT(CASE WHEN s.score IS NOT NULL OR s.is_not_applicable = true THEN 1 END) AS scored_count
    FROM public.accreditation_scorecard_sections sec
    JOIN public.accreditation_scorecard_criteria c ON c.section_id = sec.id
    LEFT JOIN public.accreditation_scores s
      ON s.criterion_id = c.id AND s.application_id = _application_id
    WHERE sec.scorecard_id = _scorecard_id
    GROUP BY sec.code, sec.name, sec.weight, sec.sort_order, sec.is_mandatory
    ORDER BY sec.sort_order
  LOOP
    _pct := CASE WHEN _section.max_possible > 0
                 THEN ROUND((_section.scored / _section.max_possible) * 100, 2)
                 ELSE 0 END;
    IF _section.is_mandatory = false AND _section.weight > 0 THEN
      _weighted_sum := _weighted_sum + (_pct * _section.weight);
      _weight_total := _weight_total + _section.weight;
    END IF;
    _sections := _sections || jsonb_build_object(
      'code', _section.code, 'name', _section.name, 'weight', _section.weight,
      'is_mandatory', _section.is_mandatory,
      'scored', _section.scored, 'max', _section.max_possible, 'percent', _pct,
      'criteria_scored', _section.scored_count, 'criteria_total', _section.total_criteria
    );
  END LOOP;

  IF _weight_total > 0 THEN
    _weighted_total := _weighted_sum / _weight_total;
  END IF;

  IF _critical_fail OR _mandatory_incomplete THEN _final_status := 'reject';
  ELSIF _weighted_total >= _pass_threshold THEN _final_status := 'accredit';
  ELSIF _weighted_total >= _conditional_threshold THEN _final_status := 'conditional';
  ELSE _final_status := 'reject'; END IF;

  IF _final_status = 'reject' THEN _stars := NULL;
  ELSIF _weighted_total >= _pass_threshold THEN _stars := 3;
  ELSIF _weighted_total >= _conditional_threshold THEN _stars := 2;
  ELSE _stars := 1;
  END IF;

  UPDATE public.accreditation_applications
  SET total_score = ROUND(_weighted_total, 2),
      section_scores = _sections,
      pass_status = _final_status,
      has_critical_failure = (_critical_fail OR _mandatory_incomplete),
      star_rating = _stars,
      score_computed_at = now()
  WHERE id = _application_id;
END; $function$;