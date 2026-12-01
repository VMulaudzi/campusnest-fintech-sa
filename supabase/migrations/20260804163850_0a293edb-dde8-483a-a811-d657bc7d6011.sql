CREATE OR REPLACE FUNCTION public.admin_delete_accommodation(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  _apps uuid[];
BEGIN
  IF NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Only super admins can delete residences';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.accommodations WHERE id = _id) THEN
    RAISE EXCEPTION 'Residence not found';
  END IF;

  UPDATE public.allocation_conflicts SET existing_accommodation_id = NULL WHERE existing_accommodation_id = _id;
  UPDATE public.allocation_conflicts SET requested_accommodation_id = NULL WHERE requested_accommodation_id = _id;
  UPDATE public.allocation_conflicts SET requested_room_id = NULL
    WHERE requested_room_id IN (SELECT id FROM public.rooms WHERE accommodation_id = _id);
  UPDATE public.applications SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.applications SET preferred_accommodation_id = NULL WHERE preferred_accommodation_id = _id;
  UPDATE public.gap_funding_requests SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.invoices SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.ledger_transactions SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.maintenance_alert_events SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.maintenance_requests SET room_id = NULL
    WHERE room_id IN (SELECT id FROM public.rooms WHERE accommodation_id = _id);
  UPDATE public.pay_authorizations SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.pay_escrow_accounts SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.pay_merchants SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.placement_charges SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.profiles SET default_building_id = NULL WHERE default_building_id = _id;
  UPDATE public.provider_applications SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.provider_compliance_documents SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.provider_invoices SET accommodation_id = NULL WHERE accommodation_id = _id;
  UPDATE public.provider_self_assessments SET accommodation_id = NULL WHERE accommodation_id = _id;

  -- Rooms use a restrictive allocation foreign key, so their allocations must
  -- be removed first. Allocation children either cascade or retain their rows
  -- with a cleared allocation reference according to their existing rules.
  DELETE FROM public.allocations
  WHERE room_id IN (SELECT id FROM public.rooms WHERE accommodation_id = _id);

  -- Accreditation history audit triggers can write back to the audit table,
  -- therefore child records must be removed before their parent applications.
  SELECT coalesce(array_agg(id), '{}') INTO _apps
  FROM public.accreditation_applications
  WHERE accommodation_id = _id;

  IF array_length(_apps, 1) IS NOT NULL THEN
    DELETE FROM public.accreditation_scores WHERE application_id = ANY(_apps);
    DELETE FROM public.accreditation_inspections WHERE application_id = ANY(_apps);
    DELETE FROM public.accreditation_documents WHERE application_id = ANY(_apps);
    DELETE FROM public.accreditation_checklist_items WHERE application_id = ANY(_apps);
    DELETE FROM public.accreditation_remediation_items
      WHERE remediation_id IN (
        SELECT id FROM public.accreditation_remediations WHERE application_id = ANY(_apps)
      );
    DELETE FROM public.accreditation_remediations WHERE application_id = ANY(_apps);
    DELETE FROM public.accreditation_audit_log WHERE application_id = ANY(_apps);
    UPDATE public.accreditation_applications SET parent_application_id = NULL
      WHERE parent_application_id = ANY(_apps);
    DELETE FROM public.accreditation_applications WHERE id = ANY(_apps);
  END IF;

  DELETE FROM public.accreditation_documents WHERE accommodation_id = _id;
  DELETE FROM public.accommodations WHERE id = _id;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_delete_accommodation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_accommodation(uuid) TO authenticated;