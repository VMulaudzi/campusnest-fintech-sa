CREATE TABLE public.campus_facilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  name text NOT NULL,
  facility_type text NOT NULL DEFAULT 'office',
  location_note text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campus_facilities TO authenticated;
GRANT ALL ON public.campus_facilities TO service_role;
ALTER TABLE public.campus_facilities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "University staff manage own facilities" ON public.campus_facilities
  FOR ALL TO authenticated
  USING (public.can_manage_university(university_id))
  WITH CHECK (public.can_manage_university(university_id));

CREATE TABLE public.campus_maintenance_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  facility_id uuid REFERENCES public.campus_facilities(id) ON DELETE SET NULL,
  zone_type text NOT NULL,
  item_code text NOT NULL,
  title text NOT NULL,
  description text,
  priority text NOT NULL DEFAULT 'medium',
  status text NOT NULL DEFAULT 'open',
  assigned_to text,
  response_notes text,
  cost numeric,
  source text NOT NULL DEFAULT 'reported',
  reported_by uuid DEFAULT auth.uid(),
  responded_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campus_maintenance_issues TO authenticated;
GRANT ALL ON public.campus_maintenance_issues TO service_role;
ALTER TABLE public.campus_maintenance_issues ENABLE ROW LEVEL SECURITY;
CREATE POLICY "University staff manage own campus issues" ON public.campus_maintenance_issues
  FOR ALL TO authenticated
  USING (public.can_manage_university(university_id))
  WITH CHECK (public.can_manage_university(university_id));
CREATE INDEX campus_maint_issues_uni_idx ON public.campus_maintenance_issues(university_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.tg_campus_issue_stamps()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.status IN ('assigned','in_progress','awaiting_parts') AND NEW.responded_at IS NULL THEN
    NEW.responded_at := now();
  END IF;
  IF NEW.status = 'resolved' AND NEW.resolved_at IS NULL THEN
    NEW.resolved_at := now();
    IF NEW.responded_at IS NULL THEN NEW.responded_at := now(); END IF;
  END IF;
  IF NEW.status <> 'resolved' THEN NEW.resolved_at := NULL; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_campus_issue_stamps BEFORE INSERT OR UPDATE ON public.campus_maintenance_issues
  FOR EACH ROW EXECUTE FUNCTION public.tg_campus_issue_stamps();