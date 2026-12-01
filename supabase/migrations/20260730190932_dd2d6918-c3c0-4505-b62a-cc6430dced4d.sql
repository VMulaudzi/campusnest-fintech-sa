ALTER TABLE public.funders ADD COLUMN IF NOT EXISTS owner_user_id uuid;

CREATE INDEX IF NOT EXISTS funders_owner_user_id_idx ON public.funders (owner_user_id);

CREATE OR REPLACE FUNCTION public.owns_funder(_funder_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.funders f
    WHERE f.id = _funder_id
      AND f.owner_user_id = auth.uid()
  )
$$;

REVOKE ALL ON FUNCTION public.owns_funder(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owns_funder(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.funds_bursary(_bursary_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.bursaries b
    JOIN public.funders f ON f.id = b.funder_id
    WHERE b.id = _bursary_id
      AND f.owner_user_id = auth.uid()
  )
$$;

REVOKE ALL ON FUNCTION public.funds_bursary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.funds_bursary(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.funds_student(_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.bursaries b
    JOIN public.funders f ON f.id = b.funder_id
    WHERE b.student_id = _student_id
      AND f.owner_user_id = auth.uid()
  )
$$;

REVOKE ALL ON FUNCTION public.funds_student(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.funds_student(uuid) TO authenticated;

-- Funder-scoped reads
CREATE POLICY "funders read own org"
ON public.funders FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'finance_officer'::app_role)
  OR (has_role(auth.uid(), 'funder'::app_role) AND owner_user_id = auth.uid())
);

CREATE POLICY "funders read their bursaries"
ON public.bursaries FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'finance_officer'::app_role)
  OR (has_role(auth.uid(), 'funder'::app_role) AND public.owns_funder(funder_id))
);

CREATE POLICY "funders read their disbursements"
ON public.disbursements FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'finance_officer'::app_role)
  OR (has_role(auth.uid(), 'funder'::app_role) AND public.funds_bursary(bursary_id))
);

CREATE POLICY "funders read their students"
ON public.students FOR SELECT TO authenticated
USING (
  has_role(auth.uid(), 'funder'::app_role) AND public.funds_student(id)
);

-- Tighten the previously unscoped funder access to disbursement requests
DROP POLICY IF EXISTS "students view own disbursement requests" ON public.disbursement_requests;
CREATE POLICY "students view own disbursement requests"
ON public.disbursement_requests FOR SELECT TO authenticated
USING (
  student_id IN (
    SELECT s.id FROM public.students s
    WHERE lower(s.email) = lower((auth.jwt() ->> 'email'))
  )
  OR has_role(auth.uid(), 'super_admin'::app_role)
  OR has_role(auth.uid(), 'finance_officer'::app_role)
  OR (has_role(auth.uid(), 'funder'::app_role) AND public.funds_bursary(bursary_id))
);

DROP POLICY IF EXISTS "admins/funders update disbursement requests" ON public.disbursement_requests;
CREATE POLICY "admins/funders update disbursement requests"
ON public.disbursement_requests FOR UPDATE TO authenticated
USING (
  has_role(auth.uid(), 'super_admin'::app_role)
  OR has_role(auth.uid(), 'finance_officer'::app_role)
  OR (has_role(auth.uid(), 'funder'::app_role) AND public.funds_bursary(bursary_id))
);