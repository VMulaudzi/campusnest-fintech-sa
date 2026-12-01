-- 1. Support programmes
CREATE TABLE public.support_programmes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  bursary_id uuid REFERENCES public.bursaries(id) ON DELETE SET NULL,
  academic_year integer NOT NULL DEFAULT EXTRACT(YEAR FROM now()),
  year_of_study integer,
  qualification text,
  support_officer text,
  status text NOT NULL DEFAULT 'active',
  physical_visits_required integer NOT NULL DEFAULT 2,
  online_visits_required integer NOT NULL DEFAULT 2,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, academic_year)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_programmes TO authenticated;
GRANT ALL ON public.support_programmes TO service_role;
ALTER TABLE public.support_programmes ENABLE ROW LEVEL SECURITY;

-- 2. Quarterly visits
CREATE TABLE public.support_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id uuid NOT NULL REFERENCES public.support_programmes(id) ON DELETE CASCADE,
  quarter integer NOT NULL CHECK (quarter BETWEEN 1 AND 4),
  mode text NOT NULL DEFAULT 'physical',
  scheduled_for date,
  completed_at timestamptz,
  status text NOT NULL DEFAULT 'planned',
  attended boolean,
  location text,
  academic_rating integer CHECK (academic_rating BETWEEN 1 AND 5),
  wellbeing_rating integer CHECK (wellbeing_rating BETWEEN 1 AND 5),
  financial_rating integer CHECK (financial_rating BETWEEN 1 AND 5),
  concerns text,
  actions text,
  officer text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (programme_id, quarter)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_visits TO authenticated;
GRANT ALL ON public.support_visits TO service_role;
ALTER TABLE public.support_visits ENABLE ROW LEVEL SECURITY;

-- 3. Progression prognosis
CREATE TABLE public.progression_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id uuid NOT NULL REFERENCES public.support_programmes(id) ON DELETE CASCADE,
  assessed_on date NOT NULL DEFAULT CURRENT_DATE,
  term text,
  credits_attempted integer,
  credits_passed integer,
  average_mark numeric,
  attendance_pct numeric,
  assignment_submission_pct numeric,
  wellbeing_score integer CHECK (wellbeing_score BETWEEN 1 AND 5),
  financial_stress_score integer CHECK (financial_stress_score BETWEEN 1 AND 5),
  housing_stability_score integer CHECK (housing_stability_score BETWEEN 1 AND 5),
  support_engagement_score integer CHECK (support_engagement_score BETWEEN 1 AND 5),
  pass_probability numeric,
  completion_probability numeric,
  risk_band text,
  drivers jsonb NOT NULL DEFAULT '[]'::jsonb,
  recommended_actions jsonb NOT NULL DEFAULT '[]'::jsonb,
  ai_summary text,
  model text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.progression_assessments TO authenticated;
GRANT ALL ON public.progression_assessments TO service_role;
ALTER TABLE public.progression_assessments ENABLE ROW LEVEL SECURITY;

-- 4. Interventions (the improvement plan)
CREATE TABLE public.support_interventions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id uuid NOT NULL REFERENCES public.support_programmes(id) ON DELETE CASCADE,
  assessment_id uuid REFERENCES public.progression_assessments(id) ON DELETE SET NULL,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'academic',
  detail text,
  owner text,
  due_date date,
  status text NOT NULL DEFAULT 'open',
  outcome text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_interventions TO authenticated;
GRANT ALL ON public.support_interventions TO service_role;
ALTER TABLE public.support_interventions ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_support_visits_programme ON public.support_visits(programme_id);
CREATE INDEX idx_progression_assessments_programme ON public.progression_assessments(programme_id);
CREATE INDEX idx_support_interventions_programme ON public.support_interventions(programme_id);
CREATE INDEX idx_support_programmes_student ON public.support_programmes(student_id);

-- Helper: may the current user manage support programmes?
CREATE OR REPLACE FUNCTION public.can_manage_support()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'super_admin')
      OR public.has_role(auth.uid(), 'finance_officer')
      OR public.has_role(auth.uid(), 'manager');
$$;
REVOKE ALL ON FUNCTION public.can_manage_support() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_support() TO authenticated;

CREATE OR REPLACE FUNCTION public.can_view_support()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.can_manage_support()
      OR public.has_role(auth.uid(), 'funder')
      OR public.has_role(auth.uid(), 'university_staff');
$$;
REVOKE ALL ON FUNCTION public.can_view_support() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_support() TO authenticated;

CREATE OR REPLACE FUNCTION public.owns_support_programme(_programme_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.support_programmes p
    WHERE p.id = _programme_id AND p.student_id = public.current_student_id()
  );
$$;
REVOKE ALL ON FUNCTION public.owns_support_programme(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_support_programme(uuid) TO authenticated;

-- Policies
CREATE POLICY "Staff manage support programmes" ON public.support_programmes
  FOR ALL TO authenticated USING (public.can_manage_support()) WITH CHECK (public.can_manage_support());
CREATE POLICY "Partners view support programmes" ON public.support_programmes
  FOR SELECT TO authenticated USING (public.can_view_support());
CREATE POLICY "Students view own support programme" ON public.support_programmes
  FOR SELECT TO authenticated USING (student_id = public.current_student_id());

CREATE POLICY "Staff manage support visits" ON public.support_visits
  FOR ALL TO authenticated USING (public.can_manage_support()) WITH CHECK (public.can_manage_support());
CREATE POLICY "Partners view support visits" ON public.support_visits
  FOR SELECT TO authenticated USING (public.can_view_support());
CREATE POLICY "Students view own support visits" ON public.support_visits
  FOR SELECT TO authenticated USING (public.owns_support_programme(programme_id));

CREATE POLICY "Staff manage progression assessments" ON public.progression_assessments
  FOR ALL TO authenticated USING (public.can_manage_support()) WITH CHECK (public.can_manage_support());
CREATE POLICY "Partners view progression assessments" ON public.progression_assessments
  FOR SELECT TO authenticated USING (public.can_view_support());
CREATE POLICY "Students view own progression assessments" ON public.progression_assessments
  FOR SELECT TO authenticated USING (public.owns_support_programme(programme_id));

CREATE POLICY "Staff manage support interventions" ON public.support_interventions
  FOR ALL TO authenticated USING (public.can_manage_support()) WITH CHECK (public.can_manage_support());
CREATE POLICY "Partners view support interventions" ON public.support_interventions
  FOR SELECT TO authenticated USING (public.can_view_support());
CREATE POLICY "Students view own support interventions" ON public.support_interventions
  FOR SELECT TO authenticated USING (public.owns_support_programme(programme_id));

-- updated_at triggers
CREATE TRIGGER trg_support_programmes_updated BEFORE UPDATE ON public.support_programmes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_support_visits_updated BEFORE UPDATE ON public.support_visits
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_progression_assessments_updated BEFORE UPDATE ON public.progression_assessments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_support_interventions_updated BEFORE UPDATE ON public.support_interventions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create the 4 quarterly visit slots (2 physical, 2 online) for a new programme
CREATE OR REPLACE FUNCTION public.tg_seed_support_visits()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.support_visits (programme_id, quarter, mode, officer)
  VALUES
    (NEW.id, 1, 'physical', NEW.support_officer),
    (NEW.id, 2, 'online',   NEW.support_officer),
    (NEW.id, 3, 'physical', NEW.support_officer),
    (NEW.id, 4, 'online',   NEW.support_officer)
  ON CONFLICT (programme_id, quarter) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_seed_support_visits AFTER INSERT ON public.support_programmes
  FOR EACH ROW EXECUTE FUNCTION public.tg_seed_support_visits();