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
    INSERT INTO public.support_interventions (programme_id, category, title, detail, owner, status)
    VALUES (
      prog_id,
      'monitoring',
      format('Q%s %s student check-in', NEW.quarter, NEW.academic_year),
      concat_ws(E'\n',
        format('Attendance: %s/%s classes', NEW.classes_attended, NEW.classes_scheduled),
        CASE WHEN NEW.wellbeing_rating IS NOT NULL THEN format('Wellbeing: %s/5', NEW.wellbeing_rating) END,
        NULLIF(NEW.academic_status, ''),
        NULLIF(NEW.status_update, ''),
        NULLIF(NEW.wellbeing_notes, ''),
        NULLIF(NEW.concerns, ''),
        NULLIF(NEW.support_requested, '')
      ),
      'Student self-report',
      'open'
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_thrive_checkin_intervention() FROM PUBLIC, anon, authenticated;