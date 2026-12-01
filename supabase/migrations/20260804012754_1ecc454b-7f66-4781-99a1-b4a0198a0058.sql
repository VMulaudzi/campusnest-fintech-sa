CREATE TABLE public.thrive_student_checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  programme_id uuid REFERENCES public.support_programmes(id) ON DELETE SET NULL,
  quarter smallint NOT NULL CHECK (quarter BETWEEN 1 AND 4),
  academic_year smallint NOT NULL,
  classes_attended integer NOT NULL DEFAULT 0 CHECK (classes_attended >= 0),
  classes_scheduled integer NOT NULL DEFAULT 0 CHECK (classes_scheduled >= 0),
  attendance_pct numeric GENERATED ALWAYS AS (
    CASE WHEN classes_scheduled > 0
      THEN round((classes_attended::numeric / classes_scheduled::numeric) * 100, 1)
      ELSE NULL END
  ) STORED,
  wellbeing_rating smallint CHECK (wellbeing_rating BETWEEN 1 AND 5),
  wellbeing_notes text,
  academic_status text,
  status_update text,
  concerns text,
  support_requested text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, academic_year, quarter)
);

GRANT SELECT, INSERT, UPDATE ON public.thrive_student_checkins TO authenticated;
GRANT ALL ON public.thrive_student_checkins TO service_role;

ALTER TABLE public.thrive_student_checkins ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Students manage own check-ins"
ON public.thrive_student_checkins FOR SELECT TO authenticated
USING (student_id = public.current_student_id() OR public.can_view_support());

CREATE POLICY "Students submit own check-ins"
ON public.thrive_student_checkins FOR INSERT TO authenticated
WITH CHECK (student_id = public.current_student_id());

CREATE POLICY "Students edit unreviewed check-ins"
ON public.thrive_student_checkins FOR UPDATE TO authenticated
USING (
  (student_id = public.current_student_id() AND reviewed_at IS NULL)
  OR public.can_manage_support()
)
WITH CHECK (
  (student_id = public.current_student_id() AND reviewed_at IS NULL)
  OR public.can_manage_support()
);

CREATE TRIGGER trg_thrive_checkins_updated_at
BEFORE UPDATE ON public.thrive_student_checkins
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.tg_thrive_checkin_intervention()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  prog_id uuid;
BEGIN
  prog_id := NEW.programme_id;
  IF prog_id IS NULL THEN
    SELECT p.id INTO prog_id FROM public.support_programmes p
    WHERE p.student_id = NEW.student_id
    ORDER BY p.created_at DESC LIMIT 1;
  END IF;

  IF prog_id IS NOT NULL THEN
    INSERT INTO public.support_interventions (programme_id, category, title, description, status, created_at)
    VALUES (
      prog_id,
      'monitoring',
      format('Q%s %s student check-in', NEW.quarter, NEW.academic_year),
      concat_ws(E'\n',
        format('Attendance: %s/%s classes', NEW.classes_attended, NEW.classes_scheduled),
        CASE WHEN NEW.wellbeing_rating IS NOT NULL THEN format('Wellbeing: %s/5', NEW.wellbeing_rating) END,
        NULLIF(NEW.status_update, ''),
        NULLIF(NEW.wellbeing_notes, ''),
        NULLIF(NEW.concerns, ''),
        NULLIF(NEW.support_requested, '')
      ),
      'open',
      now()
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_thrive_checkin_intervention() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_thrive_checkin_intervention
AFTER INSERT ON public.thrive_student_checkins
FOR EACH ROW EXECUTE FUNCTION public.tg_thrive_checkin_intervention();