CREATE OR REPLACE FUNCTION public.admin_link_applicant_to_student(_applicant_student_id uuid, _target_student_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid; _target_uid uuid;
BEGIN
  IF NOT public.is_portfolio_admin() THEN RAISE EXCEPTION 'Only Grow-Link admins can link student records'; END IF;
  IF _applicant_student_id = _target_student_id THEN RAISE EXCEPTION 'Pick two different records'; END IF;
  SELECT user_id INTO _uid FROM public.students WHERE id = _applicant_student_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Applicant record not found'; END IF;
  SELECT user_id INTO _target_uid FROM public.students WHERE id = _target_student_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Student record not found'; END IF;
  IF _target_uid IS NOT NULL AND _uid IS NOT NULL AND _target_uid <> _uid THEN
    RAISE EXCEPTION 'That student record already belongs to another account';
  END IF;
  IF EXISTS (SELECT 1 FROM public.allocations WHERE student_id = _applicant_student_id AND status IN ('active','pending'))
     AND EXISTS (SELECT 1 FROM public.allocations WHERE student_id = _target_student_id AND status IN ('active','pending')) THEN
    RAISE EXCEPTION 'Both records already have a room placement. End one placement under Allocations, then link again.';
  END IF;
  UPDATE public.applications SET student_id = _target_student_id WHERE student_id = _applicant_student_id;
  UPDATE public.allocations SET student_id = _target_student_id WHERE student_id = _applicant_student_id;
  IF _uid IS NOT NULL THEN
    UPDATE public.students SET user_id = NULL WHERE id = _applicant_student_id;
    UPDATE public.students SET user_id = _uid WHERE id = _target_student_id;
    INSERT INTO public.user_roles (user_id, role) VALUES (_uid, 'student') ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  RETURN _target_student_id;
END; $$;