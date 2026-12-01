ALTER TABLE public.residence_reps ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.residence_reps ADD COLUMN IF NOT EXISTS student_id uuid REFERENCES public.students(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS residence_reps_acc_student_uniq ON public.residence_reps(accommodation_id, student_id);
UPDATE public.residence_reps r SET student_id = s.id FROM public.students s WHERE r.student_id IS NULL AND s.user_id = r.user_id;

CREATE OR REPLACE FUNCTION public.link_rep_user_on_student_claim()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    UPDATE public.residence_reps SET user_id = NEW.user_id WHERE student_id = NEW.id AND user_id IS NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.link_rep_user_on_student_claim() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_link_rep_user ON public.students;
CREATE TRIGGER trg_link_rep_user AFTER UPDATE OF user_id ON public.students FOR EACH ROW EXECUTE FUNCTION public.link_rep_user_on_student_claim();