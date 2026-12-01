ALTER TABLE public.service_providers
  ADD COLUMN IF NOT EXISTS is_on_retainer boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS retainer_monthly_amount numeric;

ALTER TABLE public.maintenance_requests
  ADD COLUMN IF NOT EXISTS quote_materials_amount numeric,
  ADD COLUMN IF NOT EXISTS quote_labour_amount numeric,
  ADD COLUMN IF NOT EXISTS invoice_materials_amount numeric,
  ADD COLUMN IF NOT EXISTS invoice_labour_amount numeric;

CREATE OR REPLACE FUNCTION public.provider_submit_quote(
  _token uuid, _amount numeric, _notes text DEFAULT NULL::text, _by text DEFAULT NULL::text,
  _materials numeric DEFAULT NULL::numeric, _labour numeric DEFAULT NULL::numeric)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _id uuid; _retainer boolean; _mat numeric; _lab numeric; _total numeric;
BEGIN
  SELECT COALESCE(sp.is_on_retainer, false) INTO _retainer
    FROM public.maintenance_requests m
    LEFT JOIN public.service_providers sp ON sp.id = m.assigned_provider_id
   WHERE m.completion_token = _token;

  _mat := COALESCE(_materials, _amount, 0);
  _lab := COALESCE(_labour, CASE WHEN _materials IS NULL THEN 0 ELSE 0 END);

  IF _retainer AND COALESCE(_lab, 0) > 0 THEN
    RAISE EXCEPTION 'This contractor is on a maintenance retainer and may only charge for materials';
  END IF;

  _total := COALESCE(_mat, 0) + COALESCE(_lab, 0);
  IF _total <= 0 THEN RAISE EXCEPTION 'A quotation amount is required'; END IF;

  UPDATE public.maintenance_requests
     SET quote_amount = _total,
         quote_materials_amount = _mat,
         quote_labour_amount = _lab,
         quote_notes = COALESCE(NULLIF(btrim(_notes), ''), quote_notes),
         quote_status = 'submitted',
         quote_submitted_at = now(),
         quote_decided_at = NULL,
         quote_decided_by = NULL,
         quoted_cost = _total,
         provider_accepted_by = COALESCE(NULLIF(btrim(_by), ''), provider_accepted_by),
         provider_acknowledged_at = COALESCE(provider_acknowledged_at, now()),
         job_card_number = COALESCE(job_card_number, public.next_job_card_number()),
         updated_at = now()
   WHERE completion_token = _token
     AND status NOT IN ('cancelled'::maintenance_status, 'paid'::maintenance_status)
  RETURNING id INTO _id;
  IF _id IS NULL THEN RAISE EXCEPTION 'Invalid or expired job link'; END IF;
  RETURN _id;
END; $function$;

CREATE OR REPLACE FUNCTION public.provider_submit_invoice(
  _token uuid, _invoice_number text, _amount numeric, _vat_amount numeric DEFAULT 0,
  _file_path text DEFAULT NULL::text, _file_name text DEFAULT NULL::text, _by text DEFAULT NULL::text,
  _materials numeric DEFAULT NULL::numeric, _labour numeric DEFAULT NULL::numeric)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE m record; _pr uuid; _owner uuid; _retainer boolean; _mat numeric; _lab numeric; _net numeric;
BEGIN
  SELECT * INTO m FROM public.maintenance_requests WHERE completion_token = _token;
  IF m.id IS NULL THEN RAISE EXCEPTION 'Invalid or expired job link'; END IF;

  SELECT COALESCE(is_on_retainer, false) INTO _retainer
    FROM public.service_providers WHERE id = m.assigned_provider_id;

  _mat := COALESCE(_materials, _amount, 0);
  _lab := COALESCE(_labour, 0);

  IF COALESCE(_retainer, false) AND _lab > 0 THEN
    RAISE EXCEPTION 'This contractor is on a maintenance retainer and may only invoice for materials';
  END IF;

  _net := CASE WHEN _materials IS NULL AND _labour IS NULL THEN _amount ELSE _mat + _lab END;
  IF _net IS NULL OR _net <= 0 THEN RAISE EXCEPTION 'An invoice amount is required'; END IF;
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
      || CASE WHEN _by IS NOT NULL THEN ' submitted by ' || _by ELSE '' END
      || ' (materials ' || to_char(COALESCE(_mat, 0), 'FM999999990.00')
      || ', labour ' || to_char(COALESCE(_lab, 0), 'FM999999990.00') || ')',
    m.accommodation_id, m.id, m.assigned_provider_id,
    _net, COALESCE(_vat_amount, 0), _net + COALESCE(_vat_amount, 0),
    'draft', _owner, NULLIF(btrim(_by), ''), 'service_provider',
    (now() + interval '30 days')::date
  ) RETURNING id INTO _pr;

  IF _file_path IS NOT NULL AND _owner IS NOT NULL THEN
    INSERT INTO public.payment_request_documents (payment_request_id, kind, file_name, file_path, uploaded_by)
    VALUES (_pr, 'invoice', COALESCE(_file_name, 'invoice'), _file_path, _owner);
  END IF;

  UPDATE public.maintenance_requests
     SET invoice_number = _invoice_number,
         invoice_amount = _net,
         invoice_materials_amount = _mat,
         invoice_labour_amount = _lab,
         invoice_vat_amount = COALESCE(_vat_amount, 0),
         invoice_submitted_at = now(),
         invoice_file_path = _file_path,
         invoice_file_name = _file_name,
         payment_request_id = _pr,
         final_cost = COALESCE(final_cost, _net + COALESCE(_vat_amount, 0)),
         completed_by_name = COALESCE(completed_by_name, NULLIF(btrim(_by), '')),
         updated_at = now()
   WHERE id = m.id;

  RETURN _pr;
END; $function$;

DROP FUNCTION IF EXISTS public.provider_get_maintenance_request(uuid);
CREATE FUNCTION public.provider_get_maintenance_request(_token uuid)
RETURNS TABLE(id uuid, title text, description text, priority text, status text, category text, area_type text, common_area text, accommodation_name text, room_number text, reporter_name text, reporter_role text, provider_name text, provider_notes text, completed_at timestamp with time zone, completed_by_name text, created_at timestamp with time zone, due_at timestamp with time zone, photo_count integer, provider_acknowledged_at timestamp with time zone, provider_accepted_by text, quote_amount numeric, quote_notes text, quote_status text, quote_submitted_at timestamp with time zone, quote_decided_at timestamp with time zone, quote_decision_notes text, job_card_number text, invoice_number text, invoice_amount numeric, invoice_vat_amount numeric, invoice_submitted_at timestamp with time zone, payment_request_id uuid, payment_request_reference text, payment_request_status text, provider_on_retainer boolean, quote_materials_amount numeric, quote_labour_amount numeric, invoice_materials_amount numeric, invoice_labour_amount numeric)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT m.id, m.title, m.description, m.priority::text, m.status::text, m.category::text,
         m.area_type::text, m.common_area, a.name, r.room_number, m.reporter_name,
         m.reporter_role::text, sp.name, m.provider_notes, m.completed_at, m.completed_by_name,
         m.created_at, m.due_at, COALESCE(array_length(m.photo_paths, 1), 0)::int,
         m.provider_acknowledged_at, m.provider_accepted_by,
         m.quote_amount, m.quote_notes, m.quote_status, m.quote_submitted_at,
         m.quote_decided_at, m.quote_decision_notes, m.job_card_number,
         m.invoice_number, m.invoice_amount, m.invoice_vat_amount, m.invoice_submitted_at,
         m.payment_request_id, pr.reference, pr.status,
         COALESCE(sp.is_on_retainer, false),
         m.quote_materials_amount, m.quote_labour_amount,
         m.invoice_materials_amount, m.invoice_labour_amount
    FROM public.maintenance_requests m
    LEFT JOIN public.accommodations a ON a.id = m.accommodation_id
    LEFT JOIN public.rooms r ON r.id = m.room_id
    LEFT JOIN public.service_providers sp ON sp.id = m.assigned_provider_id
    LEFT JOIN public.payment_requests pr ON pr.id = m.payment_request_id
   WHERE m.completion_token = _token
   LIMIT 1
$function$;

GRANT EXECUTE ON FUNCTION public.provider_get_maintenance_request(uuid) TO anon, authenticated;