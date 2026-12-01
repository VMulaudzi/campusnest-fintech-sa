
CREATE TABLE public.funder_allowance_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funder_id uuid NOT NULL REFERENCES public.funders(id) ON DELETE CASCADE,
  university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL,
  academic_year integer NOT NULL,
  category text NOT NULL CHECK (category IN ('accommodation','living_allowance','tuition','books','transport','data','meals','other')),
  applies_to text NOT NULL DEFAULT 'all' CHECK (applies_to IN ('all','resident','non_resident')),
  monthly_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (monthly_amount >= 0),
  months integer NOT NULL DEFAULT 10 CHECK (months BETWEEN 1 AND 12),
  annual_cap numeric(12,2) CHECK (annual_cap IS NULL OR annual_cap >= 0),
  notes text,
  locked boolean NOT NULL DEFAULT false,
  locked_at timestamptz,
  locked_by uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX funder_allowance_rules_unique
  ON public.funder_allowance_rules (
    funder_id,
    COALESCE(university_id, '00000000-0000-0000-0000-000000000000'::uuid),
    academic_year, category, applies_to
  );

CREATE TABLE public.funder_allowance_rule_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid,
  funder_id uuid,
  actor_id uuid,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.pay_transport_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  funder_id uuid REFERENCES public.funders(id) ON DELETE SET NULL,
  academic_year integer NOT NULL,
  home_address text,
  distance_km numeric(8,2),
  reason text,
  requested_amount numeric(12,2),
  approved_amount numeric(12,2),
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','under_review','approved','rejected','cancelled')),
  decision_reason text,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.funder_allowance_rules TO authenticated;
GRANT ALL ON public.funder_allowance_rules TO service_role;
GRANT SELECT ON public.funder_allowance_rule_audit TO authenticated;
GRANT ALL ON public.funder_allowance_rule_audit TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.pay_transport_applications TO authenticated;
GRANT ALL ON public.pay_transport_applications TO service_role;

CREATE OR REPLACE FUNCTION public.can_manage_allowance_rules(_funder_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(auth.uid(), 'super_admin'::app_role)
      OR (_funder_id IS NOT NULL AND public.owns_funder(_funder_id));
$$;

CREATE OR REPLACE FUNCTION public.can_view_allowance_rules(_funder_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.can_manage_allowance_rules(_funder_id)
      OR public.has_role(auth.uid(), 'finance_officer'::app_role)
      OR public.has_role(auth.uid(), 'manager'::app_role)
      OR public.has_role(auth.uid(), 'campus_admin'::app_role)
      OR public.has_role(auth.uid(), 'university_staff'::app_role)
      OR public.has_role(auth.uid(), 'university_approver'::app_role)
      OR public.has_role(auth.uid(), 'grow_link_admin'::app_role);
$$;

ALTER TABLE public.funder_allowance_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funder_allowance_rule_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pay_transport_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "View allowance rules" ON public.funder_allowance_rules
  FOR SELECT TO authenticated USING (public.can_view_allowance_rules(funder_id));
CREATE POLICY "Funders and super admins create allowance rules" ON public.funder_allowance_rules
  FOR INSERT TO authenticated WITH CHECK (public.can_manage_allowance_rules(funder_id));
CREATE POLICY "Funders and super admins edit allowance rules" ON public.funder_allowance_rules
  FOR UPDATE TO authenticated USING (public.can_manage_allowance_rules(funder_id))
  WITH CHECK (public.can_manage_allowance_rules(funder_id));
CREATE POLICY "Funders and super admins delete allowance rules" ON public.funder_allowance_rules
  FOR DELETE TO authenticated USING (public.can_manage_allowance_rules(funder_id));

CREATE POLICY "View allowance rule history" ON public.funder_allowance_rule_audit
  FOR SELECT TO authenticated USING (public.can_view_allowance_rules(funder_id));

CREATE POLICY "Students see their own transport applications" ON public.pay_transport_applications
  FOR SELECT TO authenticated USING (
    student_id = public.current_student_id()
    OR public.is_pay_operator()
    OR public.can_manage_allowance_rules(funder_id)
  );
CREATE POLICY "Students apply for transport" ON public.pay_transport_applications
  FOR INSERT TO authenticated WITH CHECK (student_id = public.current_student_id());
CREATE POLICY "Students and reviewers update transport applications" ON public.pay_transport_applications
  FOR UPDATE TO authenticated USING (
    student_id = public.current_student_id()
    OR public.is_pay_operator()
    OR public.can_manage_allowance_rules(funder_id)
  ) WITH CHECK (
    student_id = public.current_student_id()
    OR public.is_pay_operator()
    OR public.can_manage_allowance_rules(funder_id)
  );

CREATE OR REPLACE FUNCTION public.guard_locked_allowance_rule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.locked AND NOT public.can_manage_allowance_rules(OLD.funder_id) THEN
      RAISE EXCEPTION 'This allowance is locked. Only the bursary that set it or a Grow-Link super admin can change it.';
    END IF;
    INSERT INTO public.funder_allowance_rule_audit (rule_id, funder_id, actor_id, action, detail)
    VALUES (OLD.id, OLD.funder_id, auth.uid(), 'deleted', to_jsonb(OLD));
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.locked AND NOT public.can_manage_allowance_rules(OLD.funder_id) THEN
      RAISE EXCEPTION 'This allowance is locked. Only the bursary that set it or a Grow-Link super admin can change it.';
    END IF;
    NEW.updated_at := now();
    IF NEW.locked AND NOT OLD.locked THEN
      NEW.locked_at := now();
      NEW.locked_by := auth.uid();
    END IF;
    IF NOT NEW.locked AND OLD.locked THEN
      NEW.locked_at := NULL;
      NEW.locked_by := NULL;
    END IF;
    INSERT INTO public.funder_allowance_rule_audit (rule_id, funder_id, actor_id, action, detail)
    VALUES (NEW.id, NEW.funder_id, auth.uid(),
      CASE WHEN NEW.locked AND NOT OLD.locked THEN 'locked'
           WHEN NOT NEW.locked AND OLD.locked THEN 'unlocked'
           ELSE 'updated' END,
      jsonb_build_object('before', to_jsonb(OLD), 'after', to_jsonb(NEW)));
    RETURN NEW;
  END IF;

  INSERT INTO public.funder_allowance_rule_audit (rule_id, funder_id, actor_id, action, detail)
  VALUES (NEW.id, NEW.funder_id, auth.uid(), 'created', to_jsonb(NEW));
  RETURN NEW;
END;
$$;

CREATE TRIGGER funder_allowance_rules_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.funder_allowance_rules
  FOR EACH ROW EXECUTE FUNCTION public.guard_locked_allowance_rule();

CREATE TRIGGER pay_transport_applications_updated_at
  BEFORE UPDATE ON public.pay_transport_applications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_transport_apps_student ON public.pay_transport_applications (student_id, academic_year);
CREATE INDEX idx_transport_apps_status ON public.pay_transport_applications (status);
