
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TABLE public.disbursement_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bursary_id uuid NOT NULL REFERENCES public.bursaries(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  period_month date NOT NULL,
  accommodation_amount numeric(12,2) NOT NULL DEFAULT 0,
  transport_amount numeric(12,2) NOT NULL DEFAULT 0,
  books_amount numeric(12,2) NOT NULL DEFAULT 0,
  living_allowance_amount numeric(12,2) NOT NULL DEFAULT 0,
  authorize_pay_accommodation_direct boolean NOT NULL DEFAULT true,
  authorize_pay_student_direct boolean NOT NULL DEFAULT true,
  authorization_signature text NOT NULL,
  student_notes text,
  status text NOT NULL DEFAULT 'pending',
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT disbursement_requests_status_check CHECK (status IN ('pending','approved','rejected','processed'))
);

CREATE INDEX ON public.disbursement_requests (student_id, period_month DESC);
CREATE INDEX ON public.disbursement_requests (status);

GRANT SELECT, INSERT, UPDATE ON public.disbursement_requests TO authenticated;
GRANT ALL ON public.disbursement_requests TO service_role;

ALTER TABLE public.disbursement_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "students view own disbursement requests"
  ON public.disbursement_requests FOR SELECT TO authenticated
  USING (
    student_id IN (SELECT id FROM public.students WHERE lower(email) = lower((auth.jwt() ->> 'email')))
    OR public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'finance_officer')
    OR public.has_role(auth.uid(), 'funder')
  );

CREATE POLICY "students create own disbursement requests"
  ON public.disbursement_requests FOR INSERT TO authenticated
  WITH CHECK (
    student_id IN (SELECT id FROM public.students WHERE lower(email) = lower((auth.jwt() ->> 'email')))
  );

CREATE POLICY "admins/funders update disbursement requests"
  ON public.disbursement_requests FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'finance_officer')
    OR public.has_role(auth.uid(), 'funder')
  );

CREATE TRIGGER update_disbursement_requests_updated_at
  BEFORE UPDATE ON public.disbursement_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE POLICY "students view own bursaries"
  ON public.bursaries FOR SELECT TO authenticated
  USING (
    student_id IN (SELECT id FROM public.students WHERE lower(email) = lower((auth.jwt() ->> 'email')))
  );

CREATE POLICY "students view own disbursements"
  ON public.disbursements FOR SELECT TO authenticated
  USING (
    student_id IN (SELECT id FROM public.students WHERE lower(email) = lower((auth.jwt() ->> 'email')))
  );

CREATE POLICY "students view own student record"
  ON public.students FOR SELECT TO authenticated
  USING (lower(email) = lower((auth.jwt() ->> 'email')));

CREATE POLICY "auth read funders"
  ON public.funders FOR SELECT TO authenticated
  USING (true);
