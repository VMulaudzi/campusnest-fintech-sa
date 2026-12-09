ALTER TABLE public.photo_captures ADD COLUMN IF NOT EXISTS maintenance_request_id uuid REFERENCES public.maintenance_requests(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.photo_captures.maintenance_request_id IS 'Set for photos taken by a contractor through a job link (no login); user_id is then the nil uuid';

CREATE OR REPLACE FUNCTION public.register_photo_capture_by_job_link(
  _token uuid, _latitude numeric, _longitude numeric, _accuracy_m numeric,
  _device_id text, _device_label text, _device_time timestamptz DEFAULT NULL
) RETURNS TABLE (id uuid, captured_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _req uuid; _acc uuid;
BEGIN
  IF _latitude IS NULL OR _longitude IS NULL THEN
    RAISE EXCEPTION 'Photos need your location. Turn on location and try again.';
  END IF;
  SELECT m.id, m.accommodation_id INTO _req, _acc FROM public.maintenance_requests m
   WHERE m.completion_token = _token AND m.status <> 'cancelled'::maintenance_status;
  IF _req IS NULL THEN RAISE EXCEPTION 'Invalid or expired job link'; END IF;
  IF (SELECT count(*) FROM public.photo_captures p WHERE p.maintenance_request_id = _req) >= 200 THEN
    RAISE EXCEPTION 'Too many photos for this job';
  END IF;
  RETURN QUERY
  INSERT INTO public.photo_captures AS p
    (user_id, latitude, longitude, accuracy_m, device_id, device_label, context, accommodation_id, device_time, maintenance_request_id)
  VALUES ('00000000-0000-0000-0000-000000000000', _latitude, _longitude, _accuracy_m, left(_device_id, 64),
          left(_device_label, 200), 'Contractor job', _acc, _device_time, _req)
  RETURNING p.id, p.captured_at;
END $$;
REVOKE ALL ON FUNCTION public.register_photo_capture_by_job_link(uuid, numeric, numeric, numeric, text, text, timestamptz) FROM public;
GRANT EXECUTE ON FUNCTION public.register_photo_capture_by_job_link(uuid, numeric, numeric, numeric, text, text, timestamptz) TO anon, authenticated;