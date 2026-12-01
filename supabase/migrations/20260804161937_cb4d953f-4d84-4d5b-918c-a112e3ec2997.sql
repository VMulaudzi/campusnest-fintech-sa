CREATE OR REPLACE FUNCTION public.admin_delete_accommodation(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Only super admins can delete residences';
  END IF;

  UPDATE public.allocation_conflicts SET existing_accommodation_id = NULL WHERE existing_accommodation_id = _id;
  UPDATE public.allocation_conflicts SET requested_accommodation_id = NULL WHERE requested_accommodation_id = _id;
  UPDATE public.applications SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.applications SET preferred_accommodation_id = NULL WHERE preferred_accommodation_id = _id;
  UPDATE public.gap_funding_requests SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.invoices SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.ledger_transactions SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.maintenance_alert_events SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.pay_authorizations SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.pay_escrow_accounts SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.pay_merchants SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.placement_charges SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.profiles SET default_building_id = NULL WHERE default_building_id = _id;
  UPDATE public.provider_applications SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.provider_compliance_documents SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.provider_invoices SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.provider_self_assessments SET accommodation_id = NULL WHERE accommodation_id = _id;

  DELETE FROM public.accommodations WHERE id = _id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_accommodation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_accommodation(uuid) TO authenticated;