
-- 1. Fixed search_path on the remaining helper.
CREATE OR REPLACE FUNCTION public.application_transition_allowed(_from application_status, _to application_status)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $function$
  SELECT CASE _from
    WHEN 'submitted'      THEN _to IN ('under_review','rejected','withdrawn')
    WHEN 'under_review'   THEN _to IN ('approved','rejected','waitlisted','withdrawn')
    WHEN 'waitlisted'     THEN _to IN ('under_review','approved','rejected','withdrawn')
    WHEN 'approved'       THEN _to IN ('room_allocated','under_review','rejected','withdrawn')
    WHEN 'room_allocated' THEN _to IN ('approved','withdrawn')
    WHEN 'rejected'       THEN _to IN ('under_review')
    WHEN 'withdrawn'      THEN _to IN ('under_review')
    ELSE false
  END
$function$;

-- 2. Trigger-only SECURITY DEFINER functions must not be API-callable.
DO $$
DECLARE _f record;
BEGIN
  FOR _f IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prorettype = 'trigger'::regtype
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', _f.sig);
  END LOOP;
END $$;

-- Token-gated provider portal RPCs are used by signed-out technicians via a
-- secret link; keep anon EXECUTE but drop the unnecessary broad grants.
REVOKE ALL ON FUNCTION public.provider_get_maintenance_request(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.provider_acknowledge_maintenance_request(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.provider_add_maintenance_photos(uuid, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.provider_update_maintenance_status(uuid, text, text, text, numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.provider_complete_maintenance_request(uuid, text, text, numeric) FROM PUBLIC;

-- 3. Public photo reads only for accredited residences.
DROP POLICY IF EXISTS "anyone can view accommodation photos" ON storage.objects;

CREATE POLICY "public reads accredited accommodation photos"
ON storage.objects FOR SELECT TO anon, authenticated
USING (
  bucket_id = 'accommodation-photos'
  AND EXISTS (
    SELECT 1 FROM public.accommodations a
    WHERE a.id::text = (storage.foldername(objects.name))[1]
      AND a.accreditation_status = 'accredited'
  )
);

CREATE POLICY "owners and staff read own accommodation photos"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'accommodation-photos'
  AND (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'campus_admin')
    OR public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'university_staff')
    OR public.owns_accommodation(((storage.foldername(objects.name))[1])::uuid)
  )
);
