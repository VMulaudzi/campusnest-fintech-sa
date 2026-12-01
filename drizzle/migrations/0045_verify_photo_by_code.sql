CREATE OR REPLACE FUNCTION public.verify_photo_capture_code(_code text)
RETURNS TABLE (id uuid, captured_at timestamptz, latitude numeric, longitude numeric, accuracy_m numeric,
               device_id text, device_label text, context text, accommodation_name text,
               distance_from_residence_m numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _hex text := lower(regexp_replace(coalesce(_code, ''), '^\s*GLP-|[^0-9a-fA-F]', '', 'gi'));
BEGIN
  IF auth.uid() IS NULL OR length(_hex) < 10 THEN RETURN; END IF;
  RETURN QUERY
  SELECT v.* FROM public.photo_captures p
   CROSS JOIN LATERAL public.verify_photo_capture(p.id) v
   WHERE replace(p.id::text, '-', '') LIKE _hex || '%'
   LIMIT 2;
END $$;
REVOKE ALL ON FUNCTION public.verify_photo_capture_code(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.verify_photo_capture_code(text) TO authenticated;