DROP FUNCTION IF EXISTS public.provider_get_maintenance_request(uuid);

CREATE OR REPLACE FUNCTION public.provider_get_maintenance_request(_token uuid)
RETURNS TABLE(
  id uuid, title text, description text, priority text, status text, category text,
  area_type text, common_area text, accommodation_name text, room_number text,
  reporter_name text, reporter_role text, provider_name text, provider_notes text,
  completed_at timestamptz, completed_by_name text, created_at timestamptz, due_at timestamptz,
  photo_count integer, provider_acknowledged_at timestamptz, provider_accepted_by text
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT m.id,
         m.title,
         m.description,
         m.priority::text,
         m.status::text,
         m.category::text,
         m.area_type::text,
         m.common_area,
         a.name,
         r.room_number,
         m.reporter_name,
         m.reporter_role::text,
         sp.name,
         m.provider_notes,
         m.completed_at,
         m.completed_by_name,
         m.created_at,
         m.due_at,
         COALESCE(array_length(m.photo_paths, 1), 0)::int,
         m.provider_acknowledged_at,
         m.provider_accepted_by
    FROM public.maintenance_requests m
    LEFT JOIN public.accommodations a ON a.id = m.accommodation_id
    LEFT JOIN public.rooms r ON r.id = m.room_id
    LEFT JOIN public.service_providers sp ON sp.id = m.assigned_provider_id
   WHERE m.completion_token = _token
   LIMIT 1
$function$;

REVOKE ALL ON FUNCTION public.provider_get_maintenance_request(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provider_get_maintenance_request(uuid) TO anon, authenticated, service_role;