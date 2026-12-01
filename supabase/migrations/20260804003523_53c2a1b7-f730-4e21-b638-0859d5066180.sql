
CREATE OR REPLACE FUNCTION public.resolve_escrow_account(_accommodation_id uuid, _funder_id uuid)
RETURNS TABLE (id uuid, name text, status text, agent_user_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.id, e.name, e.status, e.agent_user_id
  FROM public.pay_escrow_accounts e
  WHERE (e.accommodation_id IS NOT NULL AND e.accommodation_id = _accommodation_id)
     OR (e.accommodation_id IS NULL AND e.funder_id IS NOT NULL AND e.funder_id = _funder_id)
     OR (e.accommodation_id IS NULL AND e.funder_id IS NULL)
  ORDER BY
    CASE WHEN e.accommodation_id = _accommodation_id THEN 0
         WHEN e.funder_id = _funder_id THEN 1
         ELSE 2 END,
    CASE WHEN e.status = 'approved' THEN 0 ELSE 1 END,
    e.created_at DESC
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.resolve_escrow_account(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_escrow_account(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.escrow_release_allowed(_accommodation_id uuid, _funder_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT r.status = 'approved' FROM public.resolve_escrow_account(_accommodation_id, _funder_id) r),
    false)
$$;

REVOKE ALL ON FUNCTION public.escrow_release_allowed(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escrow_release_allowed(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.tg_disbursement_requires_escrow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_funder uuid;
BEGIN
  IF NEW.status = 'paid' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'paid') THEN
    SELECT b.funder_id INTO v_funder FROM public.bursaries b WHERE b.id = NEW.bursary_id;
    IF NOT public.escrow_release_allowed(NULL::uuid, v_funder) THEN
      RAISE EXCEPTION 'This payout cannot be released: no escrow account for this funder has been approved by an escrow agent yet.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_disbursement_requires_escrow ON public.disbursements;
CREATE TRIGGER trg_disbursement_requires_escrow
BEFORE INSERT OR UPDATE ON public.disbursements
FOR EACH ROW EXECUTE FUNCTION public.tg_disbursement_requires_escrow();
