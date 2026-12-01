CREATE TABLE public.maintenance_job_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.maintenance_requests(id) ON DELETE CASCADE,
  provider_id uuid REFERENCES public.service_providers(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('quote','invoice','proof_of_payment')),
  amount numeric(12,2) CHECK (amount IS NULL OR amount >= 0),
  reference text,
  notes text,
  file_path text,
  file_name text,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','approved','declined','paid')),
  decision_note text,
  decided_by uuid,
  decided_at timestamptz,
  payment_reference text,
  paid_at timestamptz,
  uploaded_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_mjd_request ON public.maintenance_job_documents(request_id);

GRANT SELECT, INSERT, UPDATE ON public.maintenance_job_documents TO authenticated;
GRANT ALL ON public.maintenance_job_documents TO service_role;
ALTER TABLE public.maintenance_job_documents ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_job_contractor(_request_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM maintenance_requests r
    JOIN service_providers sp ON sp.id = r.assigned_provider_id
    WHERE r.id = _request_id AND sp.account_user_id = auth.uid()
  )
$$;

CREATE OR REPLACE FUNCTION public.is_job_payer(_request_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM maintenance_requests r
    WHERE r.id = _request_id
      AND (owns_accommodation(r.accommodation_id) OR is_portfolio_admin() OR staff_sees_accommodation(r.accommodation_id))
  )
$$;

CREATE OR REPLACE FUNCTION public.job_doc_folder_access(_folder text, _write_kind text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE rid uuid;
BEGIN
  BEGIN rid := _folder::uuid; EXCEPTION WHEN others THEN RETURN false; END;
  RETURN is_job_contractor(rid) OR is_job_payer(rid);
END $$;

REVOKE EXECUTE ON FUNCTION public.is_job_contractor(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_job_payer(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.job_doc_folder_access(text, text) FROM anon;

CREATE POLICY "Job parties view documents" ON public.maintenance_job_documents
  FOR SELECT TO authenticated
  USING (public.is_job_contractor(request_id) OR public.is_job_payer(request_id));

CREATE POLICY "Contractor sends quotes and invoices" ON public.maintenance_job_documents
  FOR INSERT TO authenticated
  WITH CHECK (kind IN ('quote','invoice') AND status = 'submitted' AND public.is_job_contractor(request_id));

CREATE POLICY "Landlord uploads proof of payment" ON public.maintenance_job_documents
  FOR INSERT TO authenticated
  WITH CHECK (kind = 'proof_of_payment' AND public.is_job_payer(request_id));

CREATE POLICY "Landlord decides and confirms payment" ON public.maintenance_job_documents
  FOR UPDATE TO authenticated
  USING (public.is_job_payer(request_id))
  WITH CHECK (public.is_job_payer(request_id));

CREATE OR REPLACE FUNCTION public.tg_mjd_before()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.uploaded_by := auth.uid();
    IF NEW.kind IN ('quote','invoice') THEN
      SELECT assigned_provider_id INTO NEW.provider_id FROM maintenance_requests WHERE id = NEW.request_id;
    END IF;
  ELSE
    NEW.request_id := OLD.request_id; NEW.kind := OLD.kind; NEW.provider_id := OLD.provider_id;
    NEW.amount := OLD.amount; NEW.file_path := OLD.file_path; NEW.uploaded_by := OLD.uploaded_by;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.decided_by := auth.uid(); NEW.decided_at := now();
      IF NEW.status = 'paid' AND NEW.paid_at IS NULL THEN NEW.paid_at := now(); END IF;
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER mjd_before BEFORE INSERT OR UPDATE ON public.maintenance_job_documents
  FOR EACH ROW EXECUTE FUNCTION public.tg_mjd_before();

CREATE OR REPLACE FUNCTION public.tg_mjd_after()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.kind = 'quote' AND NEW.status = 'approved' AND OLD.status IS DISTINCT FROM 'approved' THEN
    UPDATE maintenance_requests SET quoted_cost = NEW.amount WHERE id = NEW.request_id;
  ELSIF NEW.kind = 'invoice' AND NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid' THEN
    UPDATE maintenance_requests
      SET paid_at = COALESCE(NEW.paid_at, now()), final_cost = COALESCE(NEW.amount, final_cost),
          invoice_number = COALESCE(NEW.reference, invoice_number), status = 'paid'
      WHERE id = NEW.request_id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER mjd_after AFTER UPDATE ON public.maintenance_job_documents
  FOR EACH ROW EXECUTE FUNCTION public.tg_mjd_after();

CREATE POLICY "Job parties read job documents" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'job-documents' AND public.job_doc_folder_access((storage.foldername(name))[1]));
CREATE POLICY "Job parties upload job documents" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'job-documents' AND public.job_doc_folder_access((storage.foldername(name))[1]));