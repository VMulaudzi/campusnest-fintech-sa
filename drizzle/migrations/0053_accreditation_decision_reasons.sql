ALTER TABLE public.accreditation_applications
  ADD COLUMN IF NOT EXISTS decision_reasons jsonb;
COMMENT ON COLUMN public.accreditation_applications.decision_reasons IS
  'Score-card (checklist) items that caused a Reject or Conditional result, captured when the decision was made. Written only by tg_accreditation_decision_from_scorecard.';

-- Items on the score card that keep a residence from full accreditation, mirrored in src/lib/accreditation-decision.ts.
CREATE OR REPLACE FUNCTION public.accreditation_decision_reasons(_application_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'requirement_id', x.requirement_id, 'code', x.code, 'title', x.title,
           'area', x.area, 'mandatory', x.mandatory, 'reason', x.reason)
         ORDER BY x.mandatory DESC, x.area_order, x.sort_order, x.title), '[]'::jsonb)
    FROM (
      SELECT r.id AS requirement_id, r.code, r.title,
             coalesce(w.label, r.category) AS area,
             r.is_mandatory AS mandatory,
             CASE WHEN r.is_mandatory AND i.status::text = 'compliant' THEN 'no_evidence'
                  WHEN i.status::text = 'pending' THEN 'not_answered'
                  ELSE 'not_met' END AS reason,
             coalesce(w.sort_order, 100) AS area_order, coalesce(r.sort_order, 0) AS sort_order
        FROM public.accreditation_checklist_items i
        JOIN public.accreditation_requirements r ON r.id = i.requirement_id
        LEFT JOIN public.accreditation_area_weights w ON w.category = r.category
       WHERE i.application_id = _application_id
         AND (
           (NOT r.is_mandatory AND i.status::text IN ('non_compliant', 'pending'))
           OR (r.is_mandatory AND (
                 i.status::text <> 'compliant'
                 OR NOT EXISTS (SELECT 1 FROM public.accreditation_documents d
                                 WHERE d.application_id = i.application_id AND d.requirement_id = i.requirement_id)))
         )
      UNION ALL
      SELECT r.id, r.code, r.title, coalesce(w.label, r.category), true, 'not_on_checklist',
             coalesce(w.sort_order, 100), coalesce(r.sort_order, 0)
        FROM public.accreditation_requirements r
        LEFT JOIN public.accreditation_area_weights w ON w.category = r.category
       WHERE r.active AND r.university_id IS NULL AND r.standard_code IS NOT NULL
         AND EXISTS (SELECT 1 FROM public.accreditation_applications a WHERE a.id = _application_id)
         AND NOT EXISTS (SELECT 1 FROM public.accreditation_checklist_items i
                          WHERE i.application_id = _application_id AND i.requirement_id = r.id)
    ) x
$$;
REVOKE ALL ON FUNCTION public.accreditation_decision_reasons(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accreditation_decision_reasons(uuid) TO service_role;

-- Plain-language reason text built from the same list, mirrored by decisionSummary() in src/lib/accreditation-decision.ts.
CREATE OR REPLACE FUNCTION public.accreditation_decision_summary(_reasons jsonb, _outcome text, _total numeric, _pass numeric, _cond numeric)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE _mand text; _other text; _parts text[] := '{}';
BEGIN
  SELECT string_agg(format('%s (%s)', e->>'title',
           CASE e->>'reason' WHEN 'not_on_checklist' THEN 'not on the checklist'
                             WHEN 'not_answered' THEN 'not checked'
                             WHEN 'no_evidence' THEN 'no certificate attached'
                             ELSE 'not met' END), '; ')
    INTO _mand FROM jsonb_array_elements(coalesce(_reasons, '[]'::jsonb)) e WHERE (e->>'mandatory')::boolean;
  SELECT string_agg(format('%s: %s (%s)', e->>'area', e->>'title',
           CASE e->>'reason' WHEN 'not_answered' THEN 'not checked' ELSE 'not met' END), '; ')
    INTO _other FROM jsonb_array_elements(coalesce(_reasons, '[]'::jsonb)) e WHERE NOT (e->>'mandatory')::boolean;

  IF _outcome = 'reject' THEN
    _parts := _parts || format('Score card result: Reject (%s%%).', round(coalesce(_total, 0), 2));
    IF _mand IS NOT NULL THEN _parts := _parts || format('Mandatory items missing (automatic reject): %s.', _mand); END IF;
    IF coalesce(_total, 0) < _cond THEN
      _parts := _parts || format('Score is below the %s%% needed for conditional accreditation.', round(_cond));
    END IF;
    IF _other IS NOT NULL THEN _parts := _parts || format('Items not met: %s.', _other); END IF;
  ELSIF _outcome = 'conditional' THEN
    _parts := _parts || format('Score card result: Conditional (%s%%, below the %s%% needed for full accreditation).', round(coalesce(_total, 0), 2), round(_pass));
    IF _other IS NOT NULL THEN _parts := _parts || format('Conditions — fix these items: %s.', _other); END IF;
  ELSE
    _parts := _parts || format('Score card result: Accredit (%s%%).', round(coalesce(_total, 0), 2));
  END IF;
  RETURN array_to_string(_parts, ' ');
END $$;
REVOKE ALL ON FUNCTION public.accreditation_decision_summary(jsonb, text, numeric, numeric, numeric) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accreditation_decision_summary(jsonb, text, numeric, numeric, numeric) TO service_role;

-- Decisions follow the score card: reject only on a Reject result, never accredit on one, and record the items behind it.
CREATE OR REPLACE FUNCTION public.tg_accreditation_decision_from_scorecard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _pass numeric; _cond numeric; _reasons jsonb; _mandatory_missing boolean; _outcome text; _total numeric;
BEGIN
  IF NEW.status::text IS NOT DISTINCT FROM OLD.status::text OR NEW.status::text NOT IN ('rejected', 'accredited') THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(sc.pass_threshold, 80), coalesce(sc.conditional_threshold, 60) INTO _pass, _cond
    FROM public.accreditation_scorecards sc WHERE sc.id = NEW.scorecard_id;
  _pass := coalesce(_pass, 80); _cond := coalesce(_cond, 60);

  _reasons := public.accreditation_decision_reasons(NEW.id);
  _mandatory_missing := EXISTS (SELECT 1 FROM jsonb_array_elements(_reasons) e WHERE (e->>'mandatory')::boolean);
  _total := coalesce(NEW.total_score, 0);
  _outcome := CASE WHEN _mandatory_missing THEN 'reject'
                   WHEN _total >= _pass THEN 'accredit'
                   WHEN _total >= _cond THEN 'conditional'
                   ELSE 'reject' END;

  IF NEW.status::text = 'rejected' THEN
    IF _outcome <> 'reject' THEN
      RAISE EXCEPTION '%', format(
        'Cannot reject: the score card result is %s (%s%%). A rejection must come from score card items that are not met — update the checklist first.',
        CASE _outcome WHEN 'accredit' THEN 'Accredit' ELSE 'Conditional' END, round(_total, 2));
    END IF;
    NEW.decision_reasons := _reasons;
    NEW.rejection_reason := public.accreditation_decision_summary(_reasons, _outcome, _total, _pass, _cond);
  ELSE
    IF _outcome = 'reject' THEN
      RAISE EXCEPTION 'Cannot accredit: %', public.accreditation_decision_summary(_reasons, _outcome, _total, _pass, _cond);
    END IF;
    NEW.decision_reasons := CASE WHEN _outcome = 'conditional' THEN _reasons ELSE '[]'::jsonb END;
    NEW.rejection_reason := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_accreditation_decision_from_scorecard() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_accreditation_decision_from_scorecard ON public.accreditation_applications;
CREATE TRIGGER trg_accreditation_decision_from_scorecard
  BEFORE UPDATE OF status ON public.accreditation_applications
  FOR EACH ROW EXECUTE FUNCTION public.tg_accreditation_decision_from_scorecard();

-- Backfill decisions already on record (rejected, and conditionally accredited).
UPDATE public.accreditation_applications a
   SET decision_reasons = public.accreditation_decision_reasons(a.id)
 WHERE a.status::text = 'rejected' OR (a.status::text = 'accredited' AND a.pass_status = 'conditional');

UPDATE public.accreditation_applications a
   SET rejection_reason = public.accreditation_decision_summary(
         a.decision_reasons, 'reject', a.total_score,
         coalesce((SELECT sc.pass_threshold FROM public.accreditation_scorecards sc WHERE sc.id = a.scorecard_id), 80),
         coalesce((SELECT sc.conditional_threshold FROM public.accreditation_scorecards sc WHERE sc.id = a.scorecard_id), 60))
 WHERE a.status::text = 'rejected' AND a.pass_status = 'reject';