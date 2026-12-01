ALTER TABLE public.maintenance_requests
  ADD COLUMN IF NOT EXISTS quote_amount numeric,
  ADD COLUMN IF NOT EXISTS quote_notes text,
  ADD COLUMN IF NOT EXISTS quote_status text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS quote_submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS quote_decided_at timestamptz,
  ADD COLUMN IF NOT EXISTS quote_decided_by uuid,
  ADD COLUMN IF NOT EXISTS quote_decision_notes text,
  ADD COLUMN IF NOT EXISTS job_card_number text,
  ADD COLUMN IF NOT EXISTS invoice_number text,
  ADD COLUMN IF NOT EXISTS invoice_amount numeric,
  ADD COLUMN IF NOT EXISTS invoice_vat_amount numeric,
  ADD COLUMN IF NOT EXISTS invoice_submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS invoice_file_path text,
  ADD COLUMN IF NOT EXISTS invoice_file_name text,
  ADD COLUMN IF NOT EXISTS payment_request_id uuid;

DO $$ BEGIN
  ALTER TABLE public.maintenance_requests
    ADD CONSTRAINT maintenance_requests_quote_status_check
    CHECK (quote_status IN ('none','submitted','approved','declined'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE SEQUENCE IF NOT EXISTS public.job_card_seq;

CREATE OR REPLACE FUNCTION public.next_job_card_number()
RETURNS text LANGUAGE sql VOLATILE SET search_path = public AS $$
  SELECT 'JC-' || to_char(now(), 'YYMM') || '-' || lpad(nextval('public.job_card_seq')::text, 5, '0')
$$;

-- Provider sends a quotation from the job link
CREATE OR REPLACE FUNCTION public.provider_submit_quote(
  _token uuid, _amount numeric, _notes text DEFAULT NULL, _by text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
  IF _amount IS NULL OR _amount < 0 THEN RAISE EXCEPTION 'A quotation amount is required'; END IF;
  UPDATE public.maintenance_requests
     SET quote_amount = _amount,
         quote_notes = COALESCE(NULLIF(btrim(_notes), ''), quote_notes),
         quote_status = 'submitted',
         quote_submitted_at = now(),
         quote_decided_at = NULL,
         quote_decided_by = NULL,
         quoted_cost = _amount,
         provider_accepted_by = COALESCE(NULLIF(btrim(_by), ''), provider_accepted_by),
         provider_acknowledged_at = COALESCE(provider_acknowledged_at, now()),
         job_card_number = COALESCE(job_card_number, public.next_job_card_number()),
         updated_at = now()
   WHERE completion_token = _token
     AND status NOT IN ('cancelled'::maintenance_status, 'paid'::maintenance_status)
  RETURNING id INTO _id;
  IF _id IS NULL THEN RAISE EXCEPTION 'Invalid or expired job link'; END IF;
  RETURN _id;
END; $$;

-- Landlord / manager decides on the quotation
CREATE OR REPLACE FUNCTION public.decide_maintenance_quote(
  _request_id uuid, _approve boolean, _notes text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid; _acc uuid;
BEGIN
  SELECT accommodation_id INTO _acc FROM public.maintenance_requests WHERE id = _request_id;
  IF _acc IS NULL THEN RAISE EXCEPTION 'Job not found'; END IF;
  IF NOT (public.is_portfolio_admin()
          OR public.has_role(auth.uid(),'finance_officer')
          OR public.owns_accommodation(_acc)
          OR public.is_maintenance_operator()) THEN
    RAISE EXCEPTION 'You cannot decide on this quotation';
  END IF;
  UPDATE public.maintenance_requests
     SET quote_status = CASE WHEN _approve THEN 'approved' ELSE 'declined' END,
         quote_decided_at = now(),
         quote_decided_by = auth.uid(),
         quote_decision_notes = NULLIF(btrim(_notes), ''),
         job_card_number = CASE WHEN _approve THEN COALESCE(job_card_number, public.next_job_card_number()) ELSE job_card_number END,
         status = CASE WHEN _approve AND status IN ('open'::maintenance_status,'assigned'::maintenance_status)
                       THEN 'in_progress'::maintenance_status ELSE status END,
         updated_at = now()
   WHERE id = _request_id
  RETURNING id INTO _id;
  RETURN _id;
END; $$;

-- Provider submits the invoice; raises a payment request for signing
CREATE OR REPLACE FUNCTION public.provider_submit_invoice(
  _token uuid,
  _invoice_number text,
  _amount numeric,
  _vat_amount numeric DEFAULT 0,
  _file_path text DEFAULT NULL,
  _file_name text DEFAULT NULL,
  _by text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m record; _pr uuid; _owner uuid;
BEGIN
  SELECT * INTO m FROM public.maintenance_requests WHERE completion_token = _token;
  IF m.id IS NULL THEN RAISE EXCEPTION 'Invalid or expired job link'; END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'An invoice amount is required'; END IF;
  IF m.payment_request_id IS NOT NULL THEN RETURN m.payment_request_id; END IF;

  SELECT owner_user_id INTO _owner FROM public.accommodations WHERE id = m.accommodation_id;

  INSERT INTO public.payment_requests (
    category, title, description, accommodation_id, maintenance_request_id,
    service_provider_id, amount, vat_amount, total, status, created_by,
    requester_name, requester_role, payment_due_date
  ) VALUES (
    'maintenance',
    COALESCE(m.job_card_number, 'Job') || ' — ' || m.title,
    'Provider invoice ' || COALESCE(_invoice_number, '(no number)')
      || CASE WHEN _by IS NOT NULL THEN ' submitted by ' || _by ELSE '' END,
    m.accommodation_id, m.id, m.assigned_provider_id,
    _amount, COALESCE(_vat_amount, 0), _amount + COALESCE(_vat_amount, 0),
    'draft', _owner, NULLIF(btrim(_by), ''), 'service_provider',
    (now() + interval '30 days')::date
  ) RETURNING id INTO _pr;

  IF _file_path IS NOT NULL AND _owner IS NOT NULL THEN
    INSERT INTO public.payment_request_documents (payment_request_id, kind, file_name, file_path, uploaded_by)
    VALUES (_pr, 'invoice', COALESCE(_file_name, 'invoice'), _file_path, _owner);
  END IF;

  UPDATE public.maintenance_requests
     SET invoice_number = _invoice_number,
         invoice_amount = _amount,
         invoice_vat_amount = COALESCE(_vat_amount, 0),
         invoice_submitted_at = now(),
         invoice_file_path = _file_path,
         invoice_file_name = _file_name,
         payment_request_id = _pr,
         final_cost = COALESCE(final_cost, _amount + COALESCE(_vat_amount, 0)),
         completed_by_name = COALESCE(completed_by_name, NULLIF(btrim(_by), '')),
         updated_at = now()
   WHERE id = m.id;

  RETURN _pr;
END; $$;

DROP FUNCTION IF EXISTS public.provider_get_maintenance_request(uuid);
CREATE FUNCTION public.provider_get_maintenance_request(_token uuid)
RETURNS TABLE(id uuid, title text, description text, priority text, status text, category text,
  area_type text, common_area text, accommodation_name text, room_number text, reporter_name text,
  reporter_role text, provider_name text, provider_notes text, completed_at timestamptz,
  completed_by_name text, created_at timestamptz, due_at timestamptz, photo_count integer,
  provider_acknowledged_at timestamptz, provider_accepted_by text,
  quote_amount numeric, quote_notes text, quote_status text, quote_submitted_at timestamptz,
  quote_decided_at timestamptz, quote_decision_notes text, job_card_number text,
  invoice_number text, invoice_amount numeric, invoice_vat_amount numeric,
  invoice_submitted_at timestamptz, payment_request_id uuid, payment_request_reference text,
  payment_request_status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.id, m.title, m.description, m.priority::text, m.status::text, m.category::text,
         m.area_type::text, m.common_area, a.name, r.room_number, m.reporter_name,
         m.reporter_role::text, sp.name, m.provider_notes, m.completed_at, m.completed_by_name,
         m.created_at, m.due_at, COALESCE(array_length(m.photo_paths, 1), 0)::int,
         m.provider_acknowledged_at, m.provider_accepted_by,
         m.quote_amount, m.quote_notes, m.quote_status, m.quote_submitted_at,
         m.quote_decided_at, m.quote_decision_notes, m.job_card_number,
         m.invoice_number, m.invoice_amount, m.invoice_vat_amount, m.invoice_submitted_at,
         m.payment_request_id, pr.reference, pr.status
    FROM public.maintenance_requests m
    LEFT JOIN public.accommodations a ON a.id = m.accommodation_id
    LEFT JOIN public.rooms r ON r.id = m.room_id
    LEFT JOIN public.service_providers sp ON sp.id = m.assigned_provider_id
    LEFT JOIN public.payment_requests pr ON pr.id = m.payment_request_id
   WHERE m.completion_token = _token
   LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.next_job_card_number() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.next_job_card_number() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.provider_submit_quote(uuid, numeric, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.provider_submit_invoice(uuid, text, numeric, numeric, text, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.decide_maintenance_quote(uuid, boolean, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.provider_get_maintenance_request(uuid) TO anon, authenticated, service_role;
GRANT USAGE ON SEQUENCE public.job_card_seq TO authenticated, service_role;