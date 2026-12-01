CREATE OR REPLACE FUNCTION public.tg_accred_score_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _actor uuid := auth.uid();
  _crit_code text;
  _crit_title text;
  _app_id uuid := COALESCE(NEW.application_id, OLD.application_id);
  _crit_id uuid := COALESCE(NEW.criterion_id, OLD.criterion_id);
BEGIN
  -- Scores removed because their whole application is being deleted: nothing to log against.
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM public.accreditation_applications WHERE id = _app_id) THEN
    RETURN OLD;
  END IF;

  SELECT code, title INTO _crit_code, _crit_title
  FROM public.accreditation_scorecard_criteria WHERE id = _crit_id;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.score IS NOT DISTINCT FROM OLD.score
       AND NEW.is_not_applicable IS NOT DISTINCT FROM OLD.is_not_applicable
       AND COALESCE(NEW.evidence_note,'') IS NOT DISTINCT FROM COALESCE(OLD.evidence_note,'') THEN
      RETURN NEW;
    END IF;
  END IF;

  INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, old_value, new_value)
  VALUES (
    _app_id, 'score',
    CASE TG_OP WHEN 'INSERT' THEN 'score_created' WHEN 'UPDATE' THEN 'score_updated' ELSE 'score_deleted' END,
    _actor, public._actor_email(),
    COALESCE(_crit_code,'?') || ' — ' || COALESCE(_crit_title,'criterion') ||
      CASE WHEN TG_OP = 'DELETE' THEN ' (cleared)'
           WHEN NEW.is_not_applicable THEN ' set N/A'
           WHEN NEW.score IS NOT NULL THEN ' scored ' || NEW.score::text
           ELSE ' updated' END,
    CASE WHEN TG_OP <> 'INSERT' THEN jsonb_build_object('score', OLD.score, 'is_not_applicable', OLD.is_not_applicable, 'evidence_note', OLD.evidence_note) END,
    CASE WHEN TG_OP <> 'DELETE' THEN jsonb_build_object('score', NEW.score, 'is_not_applicable', NEW.is_not_applicable, 'evidence_note', NEW.evidence_note) END
  );
  RETURN COALESCE(NEW, OLD);
END $function$;

CREATE OR REPLACE FUNCTION public.tg_accred_doc_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, new_value)
    VALUES (NEW.application_id, 'document', 'document_uploaded', _actor, public._actor_email(),
            'Uploaded: ' || NEW.title,
            jsonb_build_object('title', NEW.title, 'doc_type', NEW.doc_type, 'file_size_bytes', NEW.file_size_bytes, 'storage_path', NEW.storage_path));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.application_id IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.accreditation_applications WHERE id = OLD.application_id) THEN
      RETURN OLD;
    END IF;
    INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, old_value)
    VALUES (OLD.application_id, 'document', 'document_removed', _actor, public._actor_email(),
            'Removed: ' || OLD.title,
            jsonb_build_object('title', OLD.title, 'doc_type', OLD.doc_type));
    RETURN OLD;
  END IF;
  RETURN NULL;
END $function$;