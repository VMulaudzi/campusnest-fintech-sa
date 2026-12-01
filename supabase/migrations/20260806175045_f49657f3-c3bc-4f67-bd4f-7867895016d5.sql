
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS created_by uuid;

CREATE OR REPLACE FUNCTION public.tg_students_set_created_by()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.created_by IS NULL THEN
    NEW.created_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS students_set_created_by ON public.students;
CREATE TRIGGER students_set_created_by
BEFORE INSERT ON public.students
FOR EACH ROW EXECUTE FUNCTION public.tg_students_set_created_by();

DROP POLICY IF EXISTS "verified providers can add students" ON public.students;
CREATE POLICY "verified providers can add students"
ON public.students FOR INSERT TO authenticated
WITH CHECK (public.is_verified_provider());

DROP POLICY IF EXISTS "providers read students they added" ON public.students;
CREATE POLICY "providers read students they added"
ON public.students FOR SELECT TO authenticated
USING (created_by = auth.uid() AND public.is_verified_provider());

DROP POLICY IF EXISTS "providers update students they added" ON public.students;
CREATE POLICY "providers update students they added"
ON public.students FOR UPDATE TO authenticated
USING (created_by = auth.uid() AND public.is_verified_provider())
WITH CHECK (created_by = auth.uid() AND public.is_verified_provider());

DROP POLICY IF EXISTS "provider manages own building applications" ON public.applications;
CREATE POLICY "provider manages own building applications"
ON public.applications FOR INSERT TO authenticated
WITH CHECK (
  public.is_verified_provider()
  AND public.owns_accommodation(COALESCE(accommodation_id, preferred_accommodation_id))
);
