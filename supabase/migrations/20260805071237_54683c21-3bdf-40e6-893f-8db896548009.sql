-- 1. login_attempts: system-only writes/reads
REVOKE ALL ON public.login_attempts FROM anon, authenticated;
GRANT SELECT ON public.login_attempts TO authenticated; -- super-admin SELECT policy still applies
GRANT ALL ON public.login_attempts TO service_role;

-- 2. Admin-controlled staff institution scope
CREATE TABLE IF NOT EXISTS public.staff_university_assignments (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  assigned_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.staff_university_assignments TO authenticated;
GRANT ALL ON public.staff_university_assignments TO service_role;
ALTER TABLE public.staff_university_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "super admins manage staff institutions" ON public.staff_university_assignments;
CREATE POLICY "super admins manage staff institutions"
ON public.staff_university_assignments FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "staff read own institution assignment" ON public.staff_university_assignments;
CREATE POLICY "staff read own institution assignment"
ON public.staff_university_assignments FOR SELECT TO authenticated
USING (user_id = auth.uid());

-- backfill from profiles for accounts that actually hold staff-type roles
INSERT INTO public.staff_university_assignments (user_id, university_id)
SELECT p.id, p.university_id
FROM public.profiles p
WHERE p.university_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = p.id
      AND ur.role IN ('university_staff','campus_admin','manager','finance_officer','super_admin')
  )
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.staff_university_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.university_id
  FROM public.staff_university_assignments a
  WHERE a.user_id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.assign_staff_university(_user_id uuid, _university_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Only super admins can assign staff institutions';
  END IF;

  IF _university_id IS NULL THEN
    DELETE FROM public.staff_university_assignments WHERE user_id = _user_id;
  ELSE
    INSERT INTO public.staff_university_assignments (user_id, university_id, assigned_by)
    VALUES (_user_id, _university_id, auth.uid())
    ON CONFLICT (user_id) DO UPDATE
      SET university_id = EXCLUDED.university_id,
          assigned_by = auth.uid(),
          updated_at = now();
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_staff_university(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_staff_university(uuid, uuid) TO authenticated, service_role;

-- 3. Students: explicit claim instead of implicit email matching
CREATE OR REPLACE FUNCTION public.is_student_owner(_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.students s
    WHERE s.id = _student_id AND s.user_id = auth.uid()
  )
$$;

CREATE OR REPLACE FUNCTION public.current_student_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id FROM public.students s
  WHERE s.user_id = auth.uid()
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.claim_student_record(_reference text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _email text;
  _ref text := lower(trim(coalesce(_reference, '')));
  _sid uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'You must be signed in.';
  END IF;
  IF _ref = '' THEN
    RAISE EXCEPTION 'Enter your student number or ID number.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.students s WHERE s.user_id = auth.uid()) THEN
    SELECT s.id INTO _sid FROM public.students s WHERE s.user_id = auth.uid();
    RETURN _sid;
  END IF;

  SELECT lower(u.email) INTO _email
  FROM auth.users u
  WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL;

  IF _email IS NULL THEN
    RAISE EXCEPTION 'Confirm your email address before linking your student record.';
  END IF;

  SELECT s.id INTO _sid
  FROM public.students s
  WHERE s.user_id IS NULL
    AND s.email IS NOT NULL
    AND lower(s.email) = _email
    AND (
      lower(trim(coalesce(s.student_number, ''))) = _ref
      OR lower(trim(coalesce(s.id_number, ''))) = _ref
    )
  LIMIT 1;

  IF _sid IS NULL THEN
    RAISE EXCEPTION 'No unlinked student record matches that reference and your email.';
  END IF;

  UPDATE public.students SET user_id = auth.uid() WHERE id = _sid;
  RETURN _sid;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_student_record(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_student_record(text) TO authenticated, service_role;