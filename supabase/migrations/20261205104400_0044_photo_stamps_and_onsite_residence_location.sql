CREATE TABLE public.photo_captures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  captured_at timestamptz NOT NULL DEFAULT now(),
  device_time timestamptz,
  latitude numeric NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude numeric NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m numeric CHECK (accuracy_m IS NULL OR accuracy_m >= 0),
  device_id text NOT NULL CHECK (length(device_id) BETWEEN 4 AND 64),
  device_label text CHECK (device_label IS NULL OR length(device_label) <= 200),
  context text CHECK (context IS NULL OR length(context) <= 120),
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL
);
CREATE INDEX photo_captures_user_idx ON public.photo_captures (user_id, captured_at DESC);
CREATE INDEX photo_captures_accommodation_idx ON public.photo_captures (accommodation_id);
COMMENT ON TABLE public.photo_captures IS 'Register of in-app camera photos: GPS, server time, device identifier. Rows are created only via register_photo_capture().';

GRANT SELECT ON public.photo_captures TO authenticated;
GRANT ALL ON public.photo_captures TO service_role;
ALTER TABLE public.photo_captures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own photo captures readable" ON public.photo_captures
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'));

CREATE OR REPLACE FUNCTION public.register_photo_capture(
  _latitude numeric, _longitude numeric, _accuracy_m numeric,
  _device_id text, _device_label text, _context text,
  _accommodation_id uuid DEFAULT NULL, _device_time timestamptz DEFAULT NULL
) RETURNS TABLE (id uuid, captured_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to take photos.'; END IF;
  IF _latitude IS NULL OR _longitude IS NULL THEN
    RAISE EXCEPTION 'Photos need your location. Turn on location and try again.';
  END IF;
  RETURN QUERY
  INSERT INTO public.photo_captures AS p
    (user_id, latitude, longitude, accuracy_m, device_id, device_label, context, accommodation_id, device_time)
  VALUES (auth.uid(), _latitude, _longitude, _accuracy_m, _device_id, left(_device_label, 200), left(_context, 120),
          _accommodation_id, _device_time)
  RETURNING p.id, p.captured_at;
END $$;
REVOKE ALL ON FUNCTION public.register_photo_capture(numeric, numeric, numeric, text, text, text, uuid, timestamptz) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.register_photo_capture(numeric, numeric, numeric, text, text, text, uuid, timestamptz) TO authenticated;

-- Anyone holding a photo can verify its Photo ID; the photographer's identity is not returned.
CREATE OR REPLACE FUNCTION public.verify_photo_capture(_id uuid)
RETURNS TABLE (id uuid, captured_at timestamptz, latitude numeric, longitude numeric, accuracy_m numeric,
               device_id text, device_label text, context text, accommodation_name text,
               distance_from_residence_m numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.captured_at, p.latitude, p.longitude, p.accuracy_m, p.device_id, p.device_label, p.context,
         a.name,
         CASE WHEN a.latitude IS NOT NULL AND a.longitude IS NOT NULL THEN
           round((6371000 * 2 * asin(sqrt(
             power(sin(radians((p.latitude - a.latitude)::float8) / 2), 2) +
             cos(radians(a.latitude::float8)) * cos(radians(p.latitude::float8)) *
             power(sin(radians((p.longitude - a.longitude)::float8) / 2), 2))))::numeric, 0)
         END
    FROM public.photo_captures p
    LEFT JOIN public.accommodations a ON a.id = p.accommodation_id
   WHERE p.id = _id AND auth.uid() IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.verify_photo_capture(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.verify_photo_capture(uuid) TO authenticated;

-- On-site GPS location for residences
ALTER TABLE public.accommodations
  ADD COLUMN IF NOT EXISTS location_source text,
  ADD COLUMN IF NOT EXISTS location_captured_at timestamptz,
  ADD COLUMN IF NOT EXISTS location_accuracy_m numeric,
  ADD COLUMN IF NOT EXISTS location_captured_by uuid,
  ADD COLUMN IF NOT EXISTS location_device_id text;
ALTER TABLE public.accommodations
  ADD CONSTRAINT accommodations_location_source_chk CHECK (location_source IS NULL OR location_source IN ('gps_on_site','address'));
COMMENT ON COLUMN public.accommodations.location_source IS 'gps_on_site = pin taken at the residence with a device GPS; address = looked up from the street address';

CREATE OR REPLACE FUNCTION public.capture_accommodation_location(
  _accommodation_id uuid, _latitude numeric, _longitude numeric, _accuracy_m numeric,
  _device_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first.'; END IF;
  IF NOT (public.has_role(auth.uid(), 'super_admin')
          OR public.owns_accommodation(_accommodation_id)
          OR (public.has_role(auth.uid(), 'university_staff') AND public.staff_sees_accommodation(_accommodation_id))) THEN
    RAISE EXCEPTION 'You can only set the location of a residence you manage.';
  END IF;
  IF _latitude IS NULL OR _longitude IS NULL OR _latitude NOT BETWEEN -90 AND 90 OR _longitude NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'No GPS reading received.';
  END IF;
  IF _accuracy_m IS NULL OR _accuracy_m > 100 THEN
    RAISE EXCEPTION 'GPS signal too weak (accuracy %). Stand outside at the residence and try again.', coalesce(round(_accuracy_m)::text || ' m', 'unknown');
  END IF;
  UPDATE public.accommodations
     SET latitude = round(_latitude, 7), longitude = round(_longitude, 7),
         location_source = 'gps_on_site', location_captured_at = now(),
         location_accuracy_m = round(_accuracy_m, 1), location_captured_by = auth.uid(),
         location_device_id = left(_device_id, 64)
   WHERE id = _accommodation_id;
END $$;
REVOKE ALL ON FUNCTION public.capture_accommodation_location(uuid, numeric, numeric, numeric, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.capture_accommodation_location(uuid, numeric, numeric, numeric, text) TO authenticated;

-- An accreditation cannot be submitted until the residence was located on site.
CREATE OR REPLACE FUNCTION public.tg_accred_requires_onsite_location()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status::text = 'submitted' AND OLD.status::text = 'draft' THEN
    IF NOT EXISTS (SELECT 1 FROM public.accommodations a
                    WHERE a.id = NEW.accommodation_id AND a.location_source = 'gps_on_site') THEN
      RAISE EXCEPTION 'Capture the residence''s GPS location on site before submitting.';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_accred_requires_onsite_location() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_accred_requires_onsite_location ON public.accreditation_applications;
CREATE TRIGGER trg_accred_requires_onsite_location
  BEFORE UPDATE OF status ON public.accreditation_applications
  FOR EACH ROW EXECUTE FUNCTION public.tg_accred_requires_onsite_location();