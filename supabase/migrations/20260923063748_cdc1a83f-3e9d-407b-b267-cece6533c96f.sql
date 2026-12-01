REVOKE EXECUTE ON FUNCTION public.contractor_schedule_visit(uuid, timestamptz) FROM PUBLIC, anon;

DROP FUNCTION IF EXISTS public.contractor_my_jobs();

CREATE OR REPLACE FUNCTION public.contractor_my_jobs()
RETURNS TABLE(
  id uuid, job_card_number text, title text, description text, category text, priority text,
  status text, accommodation_id uuid, accommodation_name text, room_label text, common_area text,
  student_id uuid, student_name text, due_at timestamptz, created_at timestamptz,
  assigned_at timestamptz, scheduled_for timestamptz, work_started_at timestamptz,
  provider_acknowledged_at timestamptz, completed_at timestamptz, provider_notes text,
  quoted_cost numeric, final_cost numeric, my_rating smallint
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT m.id, m.job_card_number, m.title, m.description,
         m.category::text, m.priority::text, m.status::text,
         m.accommodation_id, a.name, r.room_number, m.common_area,
         m.student_id, btrim(coalesce(s.first_name,'') || ' ' || coalesce(s.last_name,'')),
         m.due_at, m.created_at, m.assigned_at, m.scheduled_for, m.work_started_at,
         m.provider_acknowledged_at, m.completed_at,
         m.provider_notes, m.quoted_cost, m.final_cost,
         (SELECT pr.rating FROM public.provider_student_ratings pr
           WHERE pr.maintenance_request_id = m.id
             AND pr.provider_id = m.assigned_provider_id
           ORDER BY pr.created_at DESC LIMIT 1)
    FROM public.maintenance_requests m
    LEFT JOIN public.accommodations a ON a.id = m.accommodation_id
    LEFT JOIN public.rooms r ON r.id = m.room_id
    LEFT JOIN public.students s ON s.id = m.student_id
   WHERE m.assigned_provider_id = public.current_contractor_id()
     AND public.current_contractor_id() IS NOT NULL
   ORDER BY m.created_at DESC
   LIMIT 300
$function$;

REVOKE EXECUTE ON FUNCTION public.contractor_my_jobs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.contractor_my_jobs() TO authenticated;