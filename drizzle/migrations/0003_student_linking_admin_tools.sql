CREATE TABLE public.student_link_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  self_link_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT SELECT ON public.student_link_settings TO authenticated;
GRANT ALL ON public.student_link_settings TO service_role;
ALTER TABLE public.student_link_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users read link setting" ON public.student_link_settings FOR SELECT TO authenticated USING (true);
INSERT INTO public.student_link_settings (id) VALUES (true) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.admin_set_student_self_link(_enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_portfolio_admin() THEN RAISE EXCEPTION 'Only Grow-Link admins can change this setting'; END IF;
  UPDATE public.student_link_settings SET self_link_enabled = _enabled, updated_at = now(), updated_by = auth.uid() WHERE id;
END; $$;

CREATE OR REPLACE FUNCTION public.claim_student_record(_reference text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _email text;
  _ref text := lower(trim(coalesce(_reference, '')));
  _sid uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'You must be signed in.'; END IF;
  IF NOT coalesce((SELECT self_link_enabled FROM public.student_link_settings WHERE id), false) THEN
    RAISE EXCEPTION 'Self-linking is switched off. A Grow-Link admin will link your record.';
  END IF;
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
$function$;

-- Admin merges an applicant record into an existing (e.g. university-uploaded) student record.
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
  UPDATE public.applications SET student_id = _target_student_id WHERE student_id = _applicant_student_id;
  UPDATE public.allocations SET student_id = _target_student_id WHERE student_id = _applicant_student_id;
  IF _uid IS NOT NULL THEN
    UPDATE public.students SET user_id = NULL WHERE id = _applicant_student_id;
    UPDATE public.students SET user_id = _uid WHERE id = _target_student_id;
    INSERT INTO public.user_roles (user_id, role) VALUES (_uid, 'student') ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  RETURN _target_student_id;
END; $$;

-- Admin adds a student who is not yet in the system and places them in a room.
CREATE OR REPLACE FUNCTION public.admin_add_student_and_place(
  _first_name text, _last_name text, _room_id uuid, _lease_start date, _lease_end date,
  _email text DEFAULT NULL, _phone text DEFAULT NULL, _id_number text DEFAULT NULL,
  _student_number text DEFAULT NULL, _monthly_rate numeric DEFAULT NULL, _bed_label text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _sid uuid; _cap int; _used int; _rate numeric; _campus uuid;
BEGIN
  IF NOT public.is_portfolio_admin() THEN RAISE EXCEPTION 'Only Grow-Link admins can add and place students'; END IF;
  IF nullif(trim(coalesce(_first_name,'')),'') IS NULL OR nullif(trim(coalesce(_last_name,'')),'') IS NULL THEN
    RAISE EXCEPTION 'First and last name are required';
  END IF;
  IF _lease_end <= _lease_start THEN RAISE EXCEPTION 'Lease end must be after lease start'; END IF;
  SELECT r.capacity, r.monthly_rate, a.campus_id INTO _cap, _rate, _campus
    FROM public.rooms r JOIN public.accommodations a ON a.id = r.accommodation_id WHERE r.id = _room_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Room not found'; END IF;
  SELECT count(*) INTO _used FROM public.allocations WHERE room_id = _room_id AND status IN ('active','pending');
  IF _used >= _cap THEN RAISE EXCEPTION 'That room is full'; END IF;
  INSERT INTO public.students (first_name, last_name, email, phone, id_number, student_number, campus_id, created_by)
  VALUES (trim(_first_name), trim(_last_name), nullif(trim(_email),''), nullif(trim(_phone),''),
          nullif(trim(_id_number),''), nullif(trim(_student_number),''), _campus, auth.uid())
  RETURNING id INTO _sid;
  INSERT INTO public.allocations (student_id, room_id, lease_start, lease_end, monthly_rate, status, bed_label)
  VALUES (_sid, _room_id, _lease_start, _lease_end, coalesce(_monthly_rate, _rate, 0), 'active', nullif(trim(_bed_label),''));
  RETURN _sid;
END; $$;

REVOKE ALL ON FUNCTION public.admin_set_student_self_link(boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_link_applicant_to_student(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_add_student_and_place(text,text,uuid,date,date,text,text,text,text,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_student_self_link(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_link_applicant_to_student(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_add_student_and_place(text,text,uuid,date,date,text,text,text,text,numeric,text) TO authenticated;