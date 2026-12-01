ALTER TABLE public.building_finance_entries
  ADD COLUMN IF NOT EXISTS invoice_path text,
  ADD COLUMN IF NOT EXISTS invoice_file_name text;

CREATE OR REPLACE FUNCTION public.can_access_finance_invoice(_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _folder text := split_part(_name, '/', 1);
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  IF public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager')
     OR public.has_role(auth.uid(), 'finance_officer') THEN
    RETURN true;
  END IF;
  IF _folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;
  RETURN public.provider_finance_accommodation(_folder::uuid);
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_finance_invoice(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_finance_invoice(text) TO authenticated;

CREATE POLICY "finance invoices read"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'finance-invoices' AND public.can_access_finance_invoice(name));

CREATE POLICY "finance invoices upload"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'finance-invoices' AND public.can_access_finance_invoice(name));

CREATE POLICY "finance invoices delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'finance-invoices' AND public.can_access_finance_invoice(name));