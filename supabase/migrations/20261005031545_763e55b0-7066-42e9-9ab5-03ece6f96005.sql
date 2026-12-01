CREATE OR REPLACE FUNCTION public.claim_student_record(_reference text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _email text;
  _ref text := lower(trim(coalesce(_reference, '')));
  _sid uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'You must be signed in.'; END IF;
  IF _ref = '' THEN RAISE EXCEPTION 'Enter your student number or ID number.'; END IF;

  SELECT s.id INTO _sid FROM public.students s WHERE s.user_id = auth.uid() LIMIT 1;
  IF _sid IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (auth.uid(), 'student') ON CONFLICT (user_id, role) DO NOTHING;
    RETURN _sid;
  END IF;

  SELECT lower(u.email) INTO _email FROM auth.users u
  WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL;
  IF _email IS NULL THEN RAISE EXCEPTION 'Confirm your email address before linking your student record.'; END IF;

  SELECT s.id INTO _sid FROM public.students s
  WHERE s.user_id IS NULL AND s.email IS NOT NULL AND lower(s.email) = _email
    AND (lower(trim(coalesce(s.student_number, ''))) = _ref OR lower(trim(coalesce(s.id_number, ''))) = _ref)
  LIMIT 1;
  IF _sid IS NULL THEN RAISE EXCEPTION 'No unlinked student record matches that reference and your email.'; END IF;

  UPDATE public.students SET user_id = auth.uid() WHERE id = _sid;
  INSERT INTO public.user_roles (user_id, role) VALUES (auth.uid(), 'student') ON CONFLICT (user_id, role) DO NOTHING;
  RETURN _sid;
END;
$$;