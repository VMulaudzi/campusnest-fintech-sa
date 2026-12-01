CREATE TABLE public.nexus_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity text NOT NULL,
  entity_id uuid,
  entity_label text,
  action text NOT NULL,
  actor_user_id uuid,
  actor_email text,
  summary text NOT NULL,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.nexus_audit_log TO authenticated;
GRANT ALL ON public.nexus_audit_log TO service_role;

ALTER TABLE public.nexus_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read nexus audit log"
ON public.nexus_audit_log FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'campus_admin')
  OR public.has_role(auth.uid(), 'finance_officer')
);

CREATE INDEX idx_nexus_audit_created_at ON public.nexus_audit_log (created_at DESC);
CREATE INDEX idx_nexus_audit_entity ON public.nexus_audit_log (entity, entity_id);

-- ---------- opportunity_sources ----------
CREATE OR REPLACE FUNCTION public.tg_nexus_source_audit()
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
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.nexus_audit_log (entity, entity_id, entity_label, action, actor_user_id, actor_email, summary, new_value)
    VALUES ('scrape_source', NEW.id, NEW.name, 'created', _actor, _email,
            'Scrape source added: ' || NEW.name,
            jsonb_build_object('name', NEW.name, 'url', NEW.url, 'default_type', NEW.default_type, 'is_active', NEW.is_active, 'notes', NEW.notes));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.nexus_audit_log (entity, entity_id, entity_label, action, actor_user_id, actor_email, summary, old_value)
    VALUES ('scrape_source', OLD.id, OLD.name, 'deleted', _actor, _email,
            'Scrape source removed: ' || OLD.name,
            jsonb_build_object('name', OLD.name, 'url', OLD.url, 'default_type', OLD.default_type, 'is_active', OLD.is_active, 'notes', OLD.notes));
    RETURN OLD;
  END IF;

  -- UPDATE: ignore scraper bookkeeping-only changes
  IF NEW.name IS NOT DISTINCT FROM OLD.name
     AND NEW.url IS NOT DISTINCT FROM OLD.url
     AND NEW.default_type IS NOT DISTINCT FROM OLD.default_type
     AND NEW.is_active IS NOT DISTINCT FROM OLD.is_active
     AND COALESCE(NEW.notes,'') IS NOT DISTINCT FROM COALESCE(OLD.notes,'') THEN
    RETURN NEW;
  END IF;

  IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    _action := CASE WHEN NEW.is_active THEN 'activated' ELSE 'paused' END;
    _summary := CASE WHEN NEW.is_active THEN 'Scrape source resumed: ' ELSE 'Scrape source paused: ' END || NEW.name;
  ELSE
    _action := 'edited';
    _summary := 'Scrape source edited: ' || NEW.name;
  END IF;

  INSERT INTO public.nexus_audit_log (entity, entity_id, entity_label, action, actor_user_id, actor_email, summary, old_value, new_value)
  VALUES ('scrape_source', NEW.id, NEW.name, _action, _actor, _email, _summary,
          jsonb_build_object('name', OLD.name, 'url', OLD.url, 'default_type', OLD.default_type, 'is_active', OLD.is_active, 'notes', OLD.notes),
          jsonb_build_object('name', NEW.name, 'url', NEW.url, 'default_type', NEW.default_type, 'is_active', NEW.is_active, 'notes', NEW.notes));
  RETURN NEW;
END $function$;

CREATE TRIGGER trg_nexus_source_audit
AFTER INSERT OR UPDATE OR DELETE ON public.opportunity_sources
FOR EACH ROW EXECUTE FUNCTION public.tg_nexus_source_audit();

-- ---------- staged drafts / opportunities ----------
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
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.source <> 'ai_curated'::opportunity_source THEN RETURN NEW; END IF;
    INSERT INTO public.nexus_audit_log (entity, entity_id, entity_label, action, actor_user_id, actor_email, summary, new_value)
    VALUES ('draft', NEW.id, NEW.title, 'staged', _actor, _email,
            'Draft staged from scrape: ' || NEW.title,
            jsonb_build_object('title', NEW.title, 'provider_org', NEW.provider_org, 'type', NEW.type, 'is_active', NEW.is_active));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.nexus_audit_log (entity, entity_id, entity_label, action, actor_user_id, actor_email, summary, old_value)
    VALUES (CASE WHEN OLD.is_active THEN 'opportunity' ELSE 'draft' END, OLD.id, OLD.title,
            CASE WHEN OLD.is_active THEN 'deleted' ELSE 'discarded' END, _actor, _email,
            CASE WHEN OLD.is_active THEN 'Opportunity deleted: ' ELSE 'Draft discarded: ' END || OLD.title,
            jsonb_build_object('title', OLD.title, 'provider_org', OLD.provider_org, 'type', OLD.type, 'source', OLD.source, 'is_active', OLD.is_active));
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

  INSERT INTO public.nexus_audit_log (entity, entity_id, entity_label, action, actor_user_id, actor_email, summary, old_value, new_value)
  VALUES (CASE WHEN OLD.is_active THEN 'opportunity' ELSE 'draft' END, NEW.id, NEW.title, _action, _actor, _email, _summary,
          jsonb_build_object('title', OLD.title, 'provider_org', OLD.provider_org, 'type', OLD.type, 'sector', OLD.sector,
                             'province', OLD.province, 'location', OLD.location, 'description', OLD.description,
                             'application_url', OLD.application_url, 'opens_at', OLD.opens_at, 'closes_at', OLD.closes_at,
                             'eligibility', OLD.eligibility, 'documents_required', OLD.documents_required, 'is_active', OLD.is_active),
          jsonb_build_object('title', NEW.title, 'provider_org', NEW.provider_org, 'type', NEW.type, 'sector', NEW.sector,
                             'province', NEW.province, 'location', NEW.location, 'description', NEW.description,
                             'application_url', NEW.application_url, 'opens_at', NEW.opens_at, 'closes_at', NEW.closes_at,
                             'eligibility', NEW.eligibility, 'documents_required', NEW.documents_required, 'is_active', NEW.is_active));
  RETURN NEW;
END $function$;

CREATE TRIGGER trg_nexus_draft_audit
AFTER INSERT OR UPDATE OR DELETE ON public.opportunities
FOR EACH ROW EXECUTE FUNCTION public.tg_nexus_draft_audit();