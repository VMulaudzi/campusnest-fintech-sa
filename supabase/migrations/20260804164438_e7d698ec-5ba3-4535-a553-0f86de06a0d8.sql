CREATE OR REPLACE FUNCTION public.list_public_accommodations()
 RETURNS TABLE(id uuid, name text, address text, description text, photos text[], total_rooms integer, distance_from_campus_km numeric, campus_id uuid, university_id uuid, accreditation_status accreditation_status, accreditation_expires_on date, has_fire_safety_cert boolean, has_health_safety_cert boolean, has_zoning_cert boolean, has_wifi boolean, has_backup_power boolean, has_study_areas boolean, has_security_24_7 boolean, has_daily_meals boolean, has_transport_service boolean, created_at timestamp with time zone, updated_at timestamp with time zone, campus_name text, university_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  WHERE a.accreditation_status = 'accredited'
    AND (a.accreditation_expires_on IS NULL OR a.accreditation_expires_on >= current_date)
    AND EXISTS (
      SELECT 1 FROM public.accreditation_applications ap
      WHERE ap.accommodation_id = a.id
        AND ap.status = 'accredited'::accreditation_app_status
        AND ap.has_critical_failure = false
        AND (ap.pass_status IS NULL OR ap.pass_status <> 'reject')
        AND (ap.valid_until IS NULL OR ap.valid_until >= current_date)
    );
$function$;

CREATE OR REPLACE FUNCTION public.accommodation_is_accredited(_accommodation_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.list_public_accommodations() la
    WHERE la.id = _accommodation_id
  )
$function$;