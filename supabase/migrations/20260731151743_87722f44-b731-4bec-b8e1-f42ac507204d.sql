-- Goals
CREATE TABLE public.academic_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  subject text NOT NULL,
  module_code text,
  academic_year integer NOT NULL DEFAULT EXTRACT(YEAR FROM now())::int,
  term text,
  target_mark numeric(5,2) NOT NULL DEFAULT 50,
  current_mark numeric(5,2),
  credits integer,
  priority text NOT NULL DEFAULT 'medium',
  status text NOT NULL DEFAULT 'on_track',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.academic_goals TO authenticated;
GRANT ALL ON public.academic_goals TO service_role;
ALTER TABLE public.academic_goals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "academic_goals_owner_all" ON public.academic_goals
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "academic_goals_admin_read" ON public.academic_goals
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'));

CREATE INDEX academic_goals_user_idx ON public.academic_goals (user_id, academic_year);

-- Check-ins (progress over time)
CREATE TABLE public.academic_goal_checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id uuid NOT NULL REFERENCES public.academic_goals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  checkin_date date NOT NULL DEFAULT CURRENT_DATE,
  mark numeric(5,2),
  assessment text,
  confidence text,
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.academic_goal_checkins TO authenticated;
GRANT ALL ON public.academic_goal_checkins TO service_role;
ALTER TABLE public.academic_goal_checkins ENABLE ROW LEVEL SECURITY;

CREATE POLICY "academic_goal_checkins_owner_all" ON public.academic_goal_checkins
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "academic_goal_checkins_admin_read" ON public.academic_goal_checkins
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'));

CREATE INDEX academic_goal_checkins_goal_idx ON public.academic_goal_checkins (goal_id, checkin_date);

-- At-risk follow-ups
CREATE TABLE public.academic_goal_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id uuid NOT NULL REFERENCES public.academic_goals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  action text NOT NULL,
  due_date date,
  owner_note text,
  completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.academic_goal_followups TO authenticated;
GRANT ALL ON public.academic_goal_followups TO service_role;
ALTER TABLE public.academic_goal_followups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "academic_goal_followups_owner_all" ON public.academic_goal_followups
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "academic_goal_followups_admin_read" ON public.academic_goal_followups
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'));

CREATE INDEX academic_goal_followups_goal_idx ON public.academic_goal_followups (goal_id, completed, due_date);

CREATE TRIGGER academic_goals_set_updated_at
  BEFORE UPDATE ON public.academic_goals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER academic_goal_followups_set_updated_at
  BEFORE UPDATE ON public.academic_goal_followups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();