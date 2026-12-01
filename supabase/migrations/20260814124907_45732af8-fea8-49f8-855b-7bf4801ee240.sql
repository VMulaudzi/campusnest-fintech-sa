CREATE TABLE public.payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE DEFAULT ('PR-' || to_char(now(),'YYMM') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,6))),
  category text NOT NULL DEFAULT 'maintenance' CHECK (category IN ('maintenance','operations')),
  title text NOT NULL,
  description text,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  maintenance_request_id uuid REFERENCES public.maintenance_requests(id) ON DELETE SET NULL,
  service_provider_id uuid REFERENCES public.service_providers(id) ON DELETE SET NULL,
  provider_invoice_id uuid REFERENCES public.provider_invoices(id) ON DELETE SET NULL,
  amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  vat_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (vat_amount >= 0),
  total numeric(12,2) GENERATED ALWAYS AS (amount + vat_amount) STORED,
  payment_due_date date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected','paid')),
  requester_user_id uuid,
  requester_name text,
  requester_role text,
  requester_signature text,
  requested_at timestamptz,
  approver_user_id uuid,
  approver_name text,
  approver_signature text,
  approved_at timestamptz,
  decision_notes text,
  paid_at timestamptz,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_requests TO authenticated;
GRANT ALL ON public.payment_requests TO service_role;
ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "finance reads payment requests" ON public.payment_requests
  FOR SELECT TO authenticated
  USING (
    public.is_portfolio_admin()
    OR public.has_role(auth.uid(),'finance_officer')
    OR created_by = auth.uid()
    OR (accommodation_id IS NOT NULL AND public.owns_accommodation(accommodation_id))
  );

CREATE POLICY "operators create payment requests" ON public.payment_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND (
      public.is_portfolio_admin()
      OR public.has_role(auth.uid(),'finance_officer')
      OR (accommodation_id IS NOT NULL AND public.owns_accommodation(accommodation_id))
    )
  );

CREATE POLICY "finance updates payment requests" ON public.payment_requests
  FOR UPDATE TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(),'finance_officer'))
  WITH CHECK (public.is_portfolio_admin() OR public.has_role(auth.uid(),'finance_officer'));

CREATE POLICY "providers update own draft payment requests" ON public.payment_requests
  FOR UPDATE TO authenticated
  USING (
    created_by = auth.uid()
    AND status IN ('draft','submitted')
    AND NOT public.is_portfolio_admin()
  )
  WITH CHECK (
    created_by = auth.uid()
    AND status IN ('draft','submitted')
    AND approver_user_id IS NULL
    AND approved_at IS NULL
    AND approver_signature IS NULL
  );

CREATE POLICY "finance deletes payment requests" ON public.payment_requests
  FOR DELETE TO authenticated
  USING (public.is_portfolio_admin() OR public.has_role(auth.uid(),'finance_officer'));

CREATE TRIGGER trg_payment_requests_updated_at
  BEFORE UPDATE ON public.payment_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.tg_payment_request_approval_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IN ('approved','rejected','paid') AND (OLD.status IS DISTINCT FROM NEW.status) THEN
    IF NOT (public.is_portfolio_admin() OR public.has_role(auth.uid(),'finance_officer')) THEN
      RAISE EXCEPTION 'Only Grow-Link administrators or finance officers can approve payment requests';
    END IF;
    IF NEW.status = 'approved' AND NEW.requester_user_id IS NOT NULL AND NEW.requester_user_id = auth.uid() THEN
      RAISE EXCEPTION 'A payment request cannot be approved by its requester';
    END IF;
    IF NEW.status IN ('approved','rejected') THEN
      NEW.approver_user_id := COALESCE(NEW.approver_user_id, auth.uid());
      NEW.approved_at := COALESCE(NEW.approved_at, now());
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_payment_request_approval_guard
  BEFORE UPDATE ON public.payment_requests
  FOR EACH ROW EXECUTE FUNCTION public.tg_payment_request_approval_guard();

CREATE INDEX idx_payment_requests_status ON public.payment_requests(status);
CREATE INDEX idx_payment_requests_accommodation ON public.payment_requests(accommodation_id);

CREATE TABLE public.payment_request_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_request_id uuid NOT NULL REFERENCES public.payment_requests(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'invoice' CHECK (kind IN ('invoice','quote','proof_of_payment','other')),
  file_name text NOT NULL,
  file_path text NOT NULL,
  mime_type text,
  size_bytes integer,
  uploaded_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_request_documents TO authenticated;
GRANT ALL ON public.payment_request_documents TO service_role;
ALTER TABLE public.payment_request_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read payment request documents" ON public.payment_request_documents
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.payment_requests pr
    WHERE pr.id = payment_request_id
      AND (
        public.is_portfolio_admin()
        OR public.has_role(auth.uid(),'finance_officer')
        OR pr.created_by = auth.uid()
        OR (pr.accommodation_id IS NOT NULL AND public.owns_accommodation(pr.accommodation_id))
      )
  ));

CREATE POLICY "upload payment request documents" ON public.payment_request_documents
  FOR INSERT TO authenticated
  WITH CHECK (uploaded_by = auth.uid() AND EXISTS (
    SELECT 1 FROM public.payment_requests pr
    WHERE pr.id = payment_request_id
      AND (
        public.is_portfolio_admin()
        OR public.has_role(auth.uid(),'finance_officer')
        OR pr.created_by = auth.uid()
        OR (pr.accommodation_id IS NOT NULL AND public.owns_accommodation(pr.accommodation_id))
      )
  ));

CREATE POLICY "remove payment request documents" ON public.payment_request_documents
  FOR DELETE TO authenticated
  USING (
    public.is_portfolio_admin()
    OR public.has_role(auth.uid(),'finance_officer')
    OR uploaded_by = auth.uid()
  );

CREATE TRIGGER trg_payment_request_documents_updated_at
  BEFORE UPDATE ON public.payment_request_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_payment_request_documents_request ON public.payment_request_documents(payment_request_id);

CREATE POLICY "payment req docs read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'payment-request-documents' AND (
    public.is_portfolio_admin()
    OR public.has_role(auth.uid(),'finance_officer')
    OR owner = auth.uid()
  ));

CREATE POLICY "payment req docs insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'payment-request-documents' AND (
    public.is_portfolio_admin()
    OR public.has_role(auth.uid(),'finance_officer')
    OR public.has_role(auth.uid(),'accommodation_provider')
  ));

CREATE POLICY "payment req docs delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'payment-request-documents' AND (
    public.is_portfolio_admin()
    OR public.has_role(auth.uid(),'finance_officer')
    OR owner = auth.uid()
  ));