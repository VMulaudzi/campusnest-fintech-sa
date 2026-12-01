
CREATE TABLE public.accreditation_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.accreditation_applications(id) ON DELETE CASCADE,
  entity text NOT NULL CHECK (entity IN ('application','score','document','inspection')),
  action text NOT NULL,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email text,
  summary text,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX accreditation_audit_log_app_idx ON public.accreditation_audit_log (application_id, created_at DESC);
CREATE INDEX accreditation_audit_log_entity_idx ON public.accreditation_audit_log (entity);

GRANT SELECT, INSERT ON public.accreditation_audit_log TO authenticated;
GRANT ALL ON public.accreditation_audit_log TO service_role;

ALTER TABLE public.accreditation_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can view accreditation audit log"
  ON public.accreditation_audit_log FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Super admins can insert accreditation audit entries"
  ON public.accreditation_audit_log FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

-- Helper: current actor email
CREATE OR REPLACE FUNCTION public._actor_email()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT email FROM auth.users WHERE id = auth.uid() $$;

-- Applications: log status changes and other tracked field changes
CREATE OR REPLACE FUNCTION public.tg_accred_app_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, new_value)
    VALUES (NEW.id, 'application', 'created', _actor, public._actor_email(),
            'Application created (status: ' || NEW.status || ')',
            jsonb_build_object('status', NEW.status, 'reference', NEW.reference));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, old_value, new_value)
      VALUES (NEW.id, 'application', 'status_changed', _actor, public._actor_email(),
              'Status changed from ' || OLD.status || ' to ' || NEW.status,
              jsonb_build_object('status', OLD.status), jsonb_build_object('status', NEW.status));
    END IF;
    IF NEW.pass_status IS DISTINCT FROM OLD.pass_status AND NEW.pass_status IS NOT NULL THEN
      INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, old_value, new_value)
      VALUES (NEW.id, 'application', 'pass_status_changed', _actor, public._actor_email(),
              'Pass status: ' || COALESCE(OLD.pass_status,'—') || ' → ' || NEW.pass_status || ' (' || COALESCE(NEW.total_score::text,'0') || '%)',
              jsonb_build_object('pass_status', OLD.pass_status, 'total_score', OLD.total_score),
              jsonb_build_object('pass_status', NEW.pass_status, 'total_score', NEW.total_score));
    END IF;
    IF NEW.valid_until IS DISTINCT FROM OLD.valid_until OR NEW.valid_from IS DISTINCT FROM OLD.valid_from THEN
      INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, old_value, new_value)
      VALUES (NEW.id, 'application', 'validity_changed', _actor, public._actor_email(),
              'Validity updated',
              jsonb_build_object('valid_from', OLD.valid_from, 'valid_until', OLD.valid_until),
              jsonb_build_object('valid_from', NEW.valid_from, 'valid_until', NEW.valid_until));
    END IF;
    IF NEW.assessor_name IS DISTINCT FROM OLD.assessor_name THEN
      INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, old_value, new_value)
      VALUES (NEW.id, 'application', 'assessor_changed', _actor, public._actor_email(),
              'Assessor set to ' || COALESCE(NEW.assessor_name,'—'),
              jsonb_build_object('assessor_name', OLD.assessor_name),
              jsonb_build_object('assessor_name', NEW.assessor_name));
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER accred_app_audit
AFTER INSERT OR UPDATE ON public.accreditation_applications
FOR EACH ROW EXECUTE FUNCTION public.tg_accred_app_audit();

-- Scores: log every meaningful edit
CREATE OR REPLACE FUNCTION public.tg_accred_score_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _actor uuid := auth.uid();
  _crit_code text;
  _crit_title text;
  _app_id uuid := COALESCE(NEW.application_id, OLD.application_id);
  _crit_id uuid := COALESCE(NEW.criterion_id, OLD.criterion_id);
BEGIN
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
END $$;

CREATE TRIGGER accred_score_audit
AFTER INSERT OR UPDATE OR DELETE ON public.accreditation_scores
FOR EACH ROW EXECUTE FUNCTION public.tg_accred_score_audit();

-- Documents
CREATE OR REPLACE FUNCTION public.tg_accred_doc_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, new_value)
    VALUES (NEW.application_id, 'document', 'document_uploaded', _actor, public._actor_email(),
            'Uploaded: ' || NEW.title,
            jsonb_build_object('title', NEW.title, 'doc_type', NEW.doc_type, 'file_size_bytes', NEW.file_size_bytes, 'storage_path', NEW.storage_path));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, old_value)
    VALUES (OLD.application_id, 'document', 'document_removed', _actor, public._actor_email(),
            'Removed: ' || OLD.title,
            jsonb_build_object('title', OLD.title, 'doc_type', OLD.doc_type));
    RETURN OLD;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER accred_doc_audit
AFTER INSERT OR DELETE ON public.accreditation_documents
FOR EACH ROW EXECUTE FUNCTION public.tg_accred_doc_audit();

-- Inspections
CREATE OR REPLACE FUNCTION public.tg_accred_inspection_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _actor uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, new_value)
    VALUES (NEW.application_id, 'inspection', 'inspection_scheduled', _actor, public._actor_email(),
            'Inspection scheduled for ' || NEW.scheduled_on::text ||
              CASE WHEN NEW.inspector_name IS NOT NULL THEN ' with ' || NEW.inspector_name ELSE '' END,
            jsonb_build_object('scheduled_on', NEW.scheduled_on, 'inspector_name', NEW.inspector_name, 'outcome', NEW.outcome));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.outcome IS DISTINCT FROM OLD.outcome
       OR NEW.scheduled_on IS DISTINCT FROM OLD.scheduled_on
       OR COALESCE(NEW.findings,'') IS DISTINCT FROM COALESCE(OLD.findings,'')
       OR NEW.follow_up_on IS DISTINCT FROM OLD.follow_up_on
       OR COALESCE(NEW.inspector_name,'') IS DISTINCT FROM COALESCE(OLD.inspector_name,'') THEN
      INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, old_value, new_value)
      VALUES (NEW.application_id, 'inspection', 'inspection_updated', _actor, public._actor_email(),
              'Inspection updated' ||
                CASE WHEN NEW.outcome IS DISTINCT FROM OLD.outcome
                     THEN ' (outcome: ' || OLD.outcome || ' → ' || NEW.outcome || ')' ELSE '' END,
              jsonb_build_object('scheduled_on', OLD.scheduled_on, 'inspector_name', OLD.inspector_name, 'outcome', OLD.outcome, 'findings', OLD.findings, 'follow_up_on', OLD.follow_up_on),
              jsonb_build_object('scheduled_on', NEW.scheduled_on, 'inspector_name', NEW.inspector_name, 'outcome', NEW.outcome, 'findings', NEW.findings, 'follow_up_on', NEW.follow_up_on));
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.accreditation_audit_log (application_id, entity, action, actor_user_id, actor_email, summary, old_value)
    VALUES (OLD.application_id, 'inspection', 'inspection_deleted', _actor, public._actor_email(),
            'Inspection removed (' || OLD.scheduled_on::text || ')',
            jsonb_build_object('scheduled_on', OLD.scheduled_on, 'outcome', OLD.outcome));
    RETURN OLD;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER accred_inspection_audit
AFTER INSERT OR UPDATE OR DELETE ON public.accreditation_inspections
FOR EACH ROW EXECUTE FUNCTION public.tg_accred_inspection_audit();
