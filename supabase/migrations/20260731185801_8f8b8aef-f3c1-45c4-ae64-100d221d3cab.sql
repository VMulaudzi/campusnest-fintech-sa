-- 1) New status value
ALTER TYPE public.maintenance_status ADD VALUE IF NOT EXISTS 'awaiting_parts' AFTER 'in_progress';

-- 2) Provider job view now includes photos + due date
DROP FUNCTION IF EXISTS public.provider_get_maintenance_request(uuid);

CREATE OR REPLACE FUNCTION public.provider_get_maintenance_request(_token uuid)
RETURNS TABLE (
  id uuid,
  title text,
  description text,
  priority text,
  status text,
  category text,
  area_type text,
  common_area text,
  accommodation_name text,
  room_number text,
  reporter_name text,
  reporter_role text,
  provider_name text,
  provider_notes text,
  completed_at timestamptz,
  completed_by_name text,
  created_at timestamptz,
  due_at timestamptz,
  photo_count integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    r.id, r.title, r.description, r.priority::text, r.status::text,
    r.category::text, r.area_type::text, r.common_area,
    a.name, ro.room_number,
    r.reporter_name, r.reporter_role::text,
    sp.name, r.provider_notes, r.completed_at, r.completed_by_name, r.created_at,
    r.due_at,
    COALESCE(array_length(r.photo_paths, 1), 0)
  FROM public.maintenance_requests r
  LEFT JOIN public.accommodations a ON a.id = r.accommodation_id
  LEFT JOIN public.rooms ro         ON ro.id = r.room_id
  LEFT JOIN public.service_providers sp ON sp.id = r.assigned_provider_id
  WHERE r.completion_token = _token
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.provider_get_maintenance_request(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provider_get_maintenance_request(uuid) TO anon, authenticated;

-- 3) Provider status update via secure token
CREATE OR REPLACE FUNCTION public.provider_update_maintenance_status(
  _token uuid,
  _status text,
  _notes text DEFAULT NULL,
  _completed_by_name text DEFAULT NULL,
  _final_cost numeric DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid; _new maintenance_status;
BEGIN
  IF _status NOT IN ('in_progress', 'awaiting_parts', 'completed') THEN
    RAISE EXCEPTION 'Providers may only set in_progress, awaiting_parts or completed';
  END IF;
  _new := _status::maintenance_status;

  UPDATE public.maintenance_requests
     SET status = _new,
         completed_at = CASE WHEN _new = 'completed'::maintenance_status
                             THEN COALESCE(completed_at, now()) ELSE completed_at END,
         provider_notes = COALESCE(NULLIF(btrim(_notes), ''), provider_notes),
         completed_by_name = COALESCE(NULLIF(btrim(_completed_by_name), ''), completed_by_name),
         final_cost = COALESCE(_final_cost, final_cost),
         updated_at = now()
   WHERE completion_token = _token
     AND status <> 'cancelled'::maintenance_status
  RETURNING id INTO _id;

  IF _id IS NULL THEN
    RAISE EXCEPTION 'Invalid or expired job link';
  END IF;
  RETURN _id;
END; $$;

REVOKE ALL ON FUNCTION public.provider_update_maintenance_status(uuid, text, text, text, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provider_update_maintenance_status(uuid, text, text, text, numeric) TO anon, authenticated;

-- 4) Provider photo attachment via secure token
CREATE OR REPLACE FUNCTION public.provider_add_maintenance_photos(_token uuid, _paths text[])
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid; _total integer;
BEGIN
  IF _paths IS NULL OR array_length(_paths, 1) IS NULL THEN
    RAISE EXCEPTION 'No photos supplied';
  END IF;
  IF array_length(_paths, 1) > 12 THEN
    RAISE EXCEPTION 'Too many photos in one upload';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(_paths) p WHERE p !~ ('^provider/' || _token::text || '/[A-Za-z0-9._-]+$')) THEN
    RAISE EXCEPTION 'Invalid photo path';
  END IF;

  UPDATE public.maintenance_requests
     SET photo_paths = (COALESCE(photo_paths, '{}'::text[]) || _paths),
         updated_at = now()
   WHERE completion_token = _token
     AND status <> 'cancelled'::maintenance_status
  RETURNING id, COALESCE(array_length(photo_paths, 1), 0) INTO _id, _total;

  IF _id IS NULL THEN
    RAISE EXCEPTION 'Invalid or expired job link';
  END IF;
  RETURN _total;
END; $$;

REVOKE ALL ON FUNCTION public.provider_add_maintenance_photos(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provider_add_maintenance_photos(uuid, text[]) TO anon, authenticated;

-- 5) Storage: allow token-bearing providers to upload (not read) job photos
DROP POLICY IF EXISTS "provider_token_upload_maintenance_photos" ON storage.objects;
CREATE POLICY "provider_token_upload_maintenance_photos"
ON storage.objects FOR INSERT TO anon, authenticated
WITH CHECK (
  bucket_id = 'maintenance-photos'
  AND (storage.foldername(name))[1] = 'provider'
  AND EXISTS (
    SELECT 1 FROM public.maintenance_requests r
    WHERE r.completion_token::text = (storage.foldername(name))[2]
      AND r.status <> 'cancelled'::maintenance_status
  )
);