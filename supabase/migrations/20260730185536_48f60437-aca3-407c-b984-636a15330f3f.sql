-- 1. Org attribution on the audit log
ALTER TABLE public.nexus_audit_log
  ADD COLUMN IF NOT EXISTS org_id uuid,
  ADD COLUMN IF NOT EXISTS org_name text;

CREATE INDEX IF NOT EXISTS idx_nexus_audit_org ON public.nexus_audit_log (org_id, created_at DESC);

-- 2. Capture employer org (and full deletion metadata) on opportunity changes
CREATE OR REPLACE FUNCTION public.tg_nexus_draft_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _actor uuid := auth.uid();
  _email text := public._actor_email();
  _action text;
  _summary text;
  _org_id uuid;
  _org_name text;
BEGIN
  _org_id := COALESCE(NEW.employer_id, OLD.employer_id);
  SELECT e.name INTO _org_name FROM public.employer_orgs e WHERE e.id = _org_id;
  _org_name := COALESCE(_org_name, COALESCE(NEW.provider_org, OLD.provider_org));

  IF TG_OP = 'INSERT' THEN
    IF NEW.source <> 'ai_curated'::opportunity_source THEN RETURN NEW; END IF;
    INSERT INTO public.nexus_audit_log (entity, entity_id, entity_label, action, actor_user_id, actor_email, summary, new_value, org_id, org_name)
    VALUES ('draft', NEW.id, NEW.title, 'staged', _actor, _email,
            'Draft staged from scrape: ' || NEW.title,
            jsonb_build_object('title', NEW.title, 'provider_org', NEW.provider_org, 'type', NEW.type, 'is_active', NEW.is_active),
            _org_id, _org_name);
    RETURN NEW;

  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.nexus_audit_log (entity, entity_id, entity_label, action, actor_user_id, actor_email, summary, old_value, org_id, org_name)
    VALUES (CASE WHEN OLD.is_active THEN 'opportunity' ELSE 'draft' END, OLD.id, OLD.title,
            CASE WHEN OLD.is_active THEN 'deleted' ELSE 'discarded' END, _actor, _email,
            CASE WHEN OLD.is_active THEN 'Opportunity deleted: ' ELSE 'Draft discarded: ' END || OLD.title
              || ' (' || COALESCE(_org_name, 'no organisation') || ')',
            jsonb_build_object('title', OLD.title, 'provider_org', OLD.provider_org, 'type', OLD.type,
                               'source', OLD.source, 'is_active', OLD.is_active,
                               'employer_id', OLD.employer_id, 'employer_name', _org_name,
                               'posted_by', OLD.posted_by, 'deleted_at', now()),
            _org_id, _org_name);
    RETURN OLD;
  END IF;

  IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    _action := CASE WHEN NEW.is_active THEN 'published' ELSE 'unpublished' END;
    _summary := CASE WHEN NEW.is_active THEN 'Draft published: ' ELSE 'Listing unpublished: ' END || NEW.title;
  ELSIF NEW.title IS DISTINCT FROM OLD.title
     OR NEW.provider_org IS DISTINCT FROM OLD.provider_org
     OR NEW.type IS DISTINCT FROM OLD.type
     OR COALESCE(NEW.description,'') IS DISTINCT FROM COALESCE(OLD.description,'')
     OR COALESCE(NEW.sector,'') IS DISTINCT FROM COALESCE(OLD.sector,'')
     OR COALESCE(NEW.province,'') IS DISTINCT FROM COALESCE(OLD.province,'')
     OR COALESCE(NEW.location,'') IS DISTINCT FROM COALESCE(OLD.location,'')
     OR COALESCE(NEW.application_url,'') IS DISTINCT FROM COALESCE(OLD.application_url,'')
     OR NEW.opens_at IS DISTINCT FROM OLD.opens_at
     OR NEW.closes_at IS DISTINCT FROM OLD.closes_at
     OR NEW.eligibility IS DISTINCT FROM OLD.eligibility
     OR NEW.documents_required IS DISTINCT FROM OLD.documents_required THEN
    _action := 'edited';
    _summary := CASE WHEN NEW.is_active THEN 'Opportunity edited: ' ELSE 'Draft edited: ' END || NEW.title;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.nexus_audit_log (entity, entity_id, entity_label, action, actor_user_id, actor_email, summary, old_value, new_value, org_id, org_name)
  VALUES (CASE WHEN OLD.is_active THEN 'opportunity' ELSE 'draft' END, NEW.id, NEW.title, _action, _actor, _email, _summary,
          jsonb_build_object('title', OLD.title, 'provider_org', OLD.provider_org, 'type', OLD.type, 'sector', OLD.sector,
                             'province', OLD.province, 'location', OLD.location, 'description', OLD.description,
                             'application_url', OLD.application_url, 'opens_at', OLD.opens_at, 'closes_at', OLD.closes_at,
                             'eligibility', OLD.eligibility, 'documents_required', OLD.documents_required, 'is_active', OLD.is_active),
          jsonb_build_object('title', NEW.title, 'provider_org', NEW.provider_org, 'type', NEW.type, 'sector', NEW.sector,
                             'province', NEW.province, 'location', NEW.location, 'description', NEW.description,
                             'application_url', NEW.application_url, 'opens_at', NEW.opens_at, 'closes_at', NEW.closes_at,
                             'eligibility', NEW.eligibility, 'documents_required', NEW.documents_required, 'is_active', NEW.is_active),
          _org_id, _org_name);
  RETURN NEW;
END $function$;

-- 3. Employers can read audit history for their own organisation only
DROP POLICY IF EXISTS "Employers read own org audit log" ON public.nexus_audit_log;
CREATE POLICY "Employers read own org audit log"
ON public.nexus_audit_log FOR SELECT TO authenticated
USING (
  org_id IS NOT NULL
  AND public.has_role(auth.uid(), 'employer'::public.app_role)
  AND public.owns_employer_org(org_id)
);
