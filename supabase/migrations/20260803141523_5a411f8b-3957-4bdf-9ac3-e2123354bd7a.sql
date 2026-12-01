CREATE OR REPLACE VIEW public.accommodations_public
WITH (security_barrier = true) AS
SELECT
  a.id,
  a.name,
  a.address,
  a.description,
  a.photos,
  a.total_rooms,
  a.distance_from_campus_km,
  a.campus_id,
  c.university_id,
  a.accreditation_status,
  a.accreditation_expires_on,
  a.has_fire_safety_cert,
  a.has_health_safety_cert,
  a.has_zoning_cert,
  a.has_wifi,
  a.has_backup_power,
  a.has_study_areas,
  a.has_security_24_7,
  a.has_daily_meals,
  a.has_transport_service,
  a.created_at,
  a.updated_at,
  c.name AS campus_name,
  u.name AS university_name
FROM public.accommodations a
LEFT JOIN public.campuses c ON c.id = a.campus_id
LEFT JOIN public.universities u ON u.id = c.university_id
WHERE a.accreditation_status = 'accredited'::accreditation_status;

GRANT SELECT ON public.accommodations_public TO anon, authenticated;
GRANT ALL ON public.accommodations_public TO service_role;
