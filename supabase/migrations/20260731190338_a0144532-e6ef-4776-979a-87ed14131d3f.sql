
CREATE TABLE public.maintenance_cost_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.maintenance_requests(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'labour',
  description text NOT NULL,
  quantity numeric NOT NULL DEFAULT 1,
  unit_amount numeric NOT NULL DEFAULT 0,
  line_total numeric GENERATED ALWAYS AS (round(quantity * unit_amount, 2)) STORED,
  vat_applicable boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_maintenance_cost_items_request ON public.maintenance_cost_items(request_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_cost_items TO authenticated;
GRANT ALL ON public.maintenance_cost_items TO service_role;
ALTER TABLE public.maintenance_cost_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cost items manageable by operators and residence owners"
ON public.maintenance_cost_items FOR ALL TO authenticated
USING (
  public.is_maintenance_operator(auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.maintenance_requests m
    WHERE m.id = maintenance_cost_items.request_id
      AND public.owns_accommodation(m.accommodation_id)
  )
)
WITH CHECK (
  public.is_maintenance_operator(auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.maintenance_requests m
    WHERE m.id = maintenance_cost_items.request_id
      AND public.owns_accommodation(m.accommodation_id)
  )
);

CREATE TRIGGER trg_maintenance_cost_items_updated_at
BEFORE UPDATE ON public.maintenance_cost_items
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.provider_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES public.service_providers(id) ON DELETE RESTRICT,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  reference text NOT NULL UNIQUE,
  issue_date date NOT NULL DEFAULT current_date,
  due_date date NOT NULL DEFAULT (current_date + 30),
  subtotal numeric NOT NULL DEFAULT 0,
  vat_amount numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  amount_paid numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft',
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_provider_invoices_provider ON public.provider_invoices(provider_id);
CREATE INDEX idx_provider_invoices_accommodation ON public.provider_invoices(accommodation_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_invoices TO authenticated;
GRANT ALL ON public.provider_invoices TO service_role;
ALTER TABLE public.provider_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "provider invoices manageable by operators and residence owners"
ON public.provider_invoices FOR ALL TO authenticated
USING (
  public.is_maintenance_operator(auth.uid())
  OR public.owns_accommodation(accommodation_id)
)
WITH CHECK (
  public.is_maintenance_operator(auth.uid())
  OR public.owns_accommodation(accommodation_id)
);

CREATE TRIGGER trg_provider_invoices_updated_at
BEFORE UPDATE ON public.provider_invoices
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.provider_invoice_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.provider_invoices(id) ON DELETE CASCADE,
  request_id uuid REFERENCES public.maintenance_requests(id) ON DELETE SET NULL,
  description text NOT NULL,
  quantity numeric NOT NULL DEFAULT 1,
  unit_amount numeric NOT NULL DEFAULT 0,
  line_total numeric NOT NULL DEFAULT 0,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_provider_invoice_lines_invoice ON public.provider_invoice_lines(invoice_id);
CREATE INDEX idx_provider_invoice_lines_request ON public.provider_invoice_lines(request_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.provider_invoice_lines TO authenticated;
GRANT ALL ON public.provider_invoice_lines TO service_role;
ALTER TABLE public.provider_invoice_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY "provider invoice lines follow their invoice"
ON public.provider_invoice_lines FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.provider_invoices i
  WHERE i.id = provider_invoice_lines.invoice_id
    AND (public.is_maintenance_operator(auth.uid()) OR public.owns_accommodation(i.accommodation_id))
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.provider_invoices i
  WHERE i.id = provider_invoice_lines.invoice_id
    AND (public.is_maintenance_operator(auth.uid()) OR public.owns_accommodation(i.accommodation_id))
));

CREATE OR REPLACE FUNCTION public.generate_provider_invoice(_request_id uuid, _vat_rate numeric DEFAULT 0)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _req record;
  _invoice_id uuid;
  _ref text;
  _subtotal numeric := 0;
  _vat numeric := 0;
  _n integer := 0;
BEGIN
  SELECT * INTO _req FROM public.maintenance_requests WHERE id = _request_id;
  IF _req.id IS NULL THEN
    RAISE EXCEPTION 'Maintenance request not found';
  END IF;

  IF NOT (public.is_maintenance_operator(auth.uid()) OR public.owns_accommodation(_req.accommodation_id)) THEN
    RAISE EXCEPTION 'Not authorised to invoice this request';
  END IF;

  IF _req.status NOT IN ('completed', 'paid') THEN
    RAISE EXCEPTION 'Job must be completed before an invoice can be generated';
  END IF;

  IF _req.assigned_provider_id IS NULL THEN
    RAISE EXCEPTION 'Assign a service provider before invoicing';
  END IF;

  IF EXISTS (SELECT 1 FROM public.provider_invoice_lines l WHERE l.request_id = _request_id) THEN
    RAISE EXCEPTION 'An invoice already exists for this job';
  END IF;

  SELECT count(*) INTO _n FROM public.maintenance_cost_items WHERE request_id = _request_id;

  IF _n = 0 AND coalesce(_req.final_cost, 0) <= 0 THEN
    RAISE EXCEPTION 'Record at least one cost item before invoicing';
  END IF;

  _ref := 'MPI-' || to_char(now(), 'YYYYMM') || '-' || upper(substr(replace(_request_id::text, '-', ''), 1, 6));

  INSERT INTO public.provider_invoices (provider_id, accommodation_id, reference, notes, created_by)
  VALUES (_req.assigned_provider_id, _req.accommodation_id, _ref, _req.title, auth.uid())
  RETURNING id INTO _invoice_id;

  IF _n > 0 THEN
    INSERT INTO public.provider_invoice_lines (invoice_id, request_id, description, quantity, unit_amount, line_total, sort_order)
    SELECT _invoice_id, _request_id,
           initcap(c.kind) || ' - ' || c.description,
           c.quantity, c.unit_amount, c.line_total,
           row_number() OVER (ORDER BY c.created_at)
    FROM public.maintenance_cost_items c
    WHERE c.request_id = _request_id;

    SELECT coalesce(sum(line_total), 0),
           coalesce(sum(CASE WHEN vat_applicable THEN line_total ELSE 0 END), 0) * (_vat_rate / 100.0)
      INTO _subtotal, _vat
    FROM public.maintenance_cost_items WHERE request_id = _request_id;
  ELSE
    INSERT INTO public.provider_invoice_lines (invoice_id, request_id, description, quantity, unit_amount, line_total, sort_order)
    VALUES (_invoice_id, _request_id, _req.title, 1, _req.final_cost, _req.final_cost, 1);
    _subtotal := _req.final_cost;
    _vat := 0;
  END IF;

  UPDATE public.provider_invoices
     SET subtotal = round(_subtotal, 2),
         vat_amount = round(_vat, 2),
         total = round(_subtotal + _vat, 2)
   WHERE id = _invoice_id;

  UPDATE public.maintenance_requests
     SET final_cost = round(_subtotal + _vat, 2)
   WHERE id = _request_id;

  RETURN _invoice_id;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_provider_invoice(uuid, numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.generate_provider_invoice(uuid, numeric) FROM anon;
GRANT EXECUTE ON FUNCTION public.generate_provider_invoice(uuid, numeric) TO authenticated;
