-- 1) Public residence listing: invoker view over a pinned security-definer function
CREATE OR REPLACE FUNCTION public.list_public_accommodations()
RETURNS TABLE (
  id uuid,
  name text,
  address text,
  description text,
  photos text[],
  total_rooms integer,
  distance_from_campus_km numeric(6,2),
  campus_id uuid,
  university_id uuid,
  accreditation_status public.accreditation_status,
  accreditation_expires_on date,
  has_fire_safety_cert boolean,
  has_health_safety_cert boolean,
  has_zoning_cert boolean,
  has_wifi boolean,
  has_backup_power boolean,
  has_study_areas boolean,
  has_security_24_7 boolean,
  has_daily_meals boolean,
  has_transport_service boolean,
  created_at timestamptz,
  updated_at timestamptz,
  campus_name text,
  university_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.id, a.name, a.address, a.description, a.photos, a.total_rooms,
         a.distance_from_campus_km, a.campus_id, c.university_id,
         a.accreditation_status, a.accreditation_expires_on,
         a.has_fire_safety_cert, a.has_health_safety_cert, a.has_zoning_cert,
         a.has_wifi, a.has_backup_power, a.has_study_areas, a.has_security_24_7,
         a.has_daily_meals, a.has_transport_service,
         a.created_at, a.updated_at, c.name, u.name
  FROM public.accommodations a
  LEFT JOIN public.campuses c ON c.id = a.campus_id
  LEFT JOIN public.universities u ON u.id = c.university_id
  WHERE a.accreditation_status = 'accredited';
$$;

REVOKE ALL ON FUNCTION public.list_public_accommodations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_accommodations() TO anon, authenticated, service_role;

CREATE OR REPLACE VIEW public.accommodations_public AS
  SELECT id, name, address, description, photos, total_rooms,
         distance_from_campus_km::numeric(6,2) AS distance_from_campus_km,
         campus_id, university_id, accreditation_status, accreditation_expires_on,
         has_fire_safety_cert, has_health_safety_cert, has_zoning_cert,
         has_wifi, has_backup_power, has_study_areas, has_security_24_7,
         has_daily_meals, has_transport_service, created_at, updated_at,
         campus_name, university_name
  FROM public.list_public_accommodations();

ALTER VIEW public.accommodations_public SET (security_invoker = on);

GRANT SELECT ON public.accommodations_public TO anon, authenticated, service_role;

-- 2) Keep OTP / QR secrets away from accommodation owners
DROP POLICY IF EXISTS "Parties read authorizations" ON public.pay_authorizations;
CREATE POLICY "Parties read authorizations"
ON public.pay_authorizations FOR SELECT TO authenticated
USING (student_id = public.current_student_id() OR public.is_pay_operator());

-- 3) Provider contact details can be edited by the owner or platform admins
CREATE OR REPLACE FUNCTION public.update_partner_contact(
  _verification_id uuid,
  _contact_person text,
  _contact_email text,
  _contact_phone text,
  _website text,
  _physical_address text,
  _province text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _owner uuid;
BEGIN
  SELECT user_id INTO _owner FROM public.partner_verifications WHERE id = _verification_id;
  IF _owner IS NULL THEN
    RAISE EXCEPTION 'Partner profile not found';
  END IF;
  IF NOT (
    _owner = auth.uid()
    OR public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'campus_admin')
    OR public.has_role(auth.uid(), 'manager')
  ) THEN
    RAISE EXCEPTION 'You are not authorised to update this partner profile';
  END IF;

  UPDATE public.partner_verifications
  SET contact_person   = NULLIF(btrim(_contact_person), ''),
      contact_email    = NULLIF(btrim(_contact_email), ''),
      contact_phone    = NULLIF(btrim(_contact_phone), ''),
      website          = NULLIF(btrim(_website), ''),
      physical_address = NULLIF(btrim(_physical_address), ''),
      province         = NULLIF(btrim(_province), ''),
      updated_at       = now()
  WHERE id = _verification_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_partner_contact(uuid, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_partner_contact(uuid, text, text, text, text, text, text) TO authenticated;