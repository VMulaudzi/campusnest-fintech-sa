-- Residences are either private (a landlord) or university-owned (the university's Student Housing unit is the landlord).
ALTER TABLE public.accommodations
  ADD COLUMN IF NOT EXISTS ownership text NOT NULL DEFAULT 'private',
  ADD COLUMN IF NOT EXISTS owner_university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL;

ALTER TABLE public.accommodations
  ADD CONSTRAINT accommodations_ownership_check CHECK (ownership IN ('private','university')),
  ADD CONSTRAINT accommodations_university_owner_check CHECK (ownership = 'private' OR owner_university_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS accommodations_owner_university_idx ON public.accommodations(owner_university_id) WHERE ownership = 'university';

COMMENT ON COLUMN public.accommodations.ownership IS 'private = landlord-owned; university = owned by owner_university_id, whose Student Housing unit acts as landlord';

-- Only the owning university's Student Housing staff (or platform admins / server scripts) may mark a residence
-- as university-owned or hand it back to private ownership. Landlords can never flip it.
CREATE OR REPLACE FUNCTION public.guard_accommodation_ownership()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'super_admin'::app_role) OR public.has_role(auth.uid(), 'grow_link_admin'::app_role) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.ownership = 'university' AND NOT public.can_manage_university_dept(NEW.owner_university_id, 'housing') THEN
      RAISE EXCEPTION 'Only this university''s Student Housing staff can add a university-owned residence';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.ownership IS DISTINCT FROM OLD.ownership OR NEW.owner_university_id IS DISTINCT FROM OLD.owner_university_id THEN
    IF (OLD.ownership = 'university' AND NOT public.can_manage_university_dept(OLD.owner_university_id, 'housing'))
       OR (NEW.ownership = 'university' AND NOT public.can_manage_university_dept(NEW.owner_university_id, 'housing'))
       OR (OLD.ownership = 'private' AND NEW.ownership = 'private') THEN
      RAISE EXCEPTION 'Only the owning university''s Student Housing staff can change who owns this residence';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_accommodation_ownership ON public.accommodations;
CREATE TRIGGER trg_guard_accommodation_ownership
  BEFORE INSERT OR UPDATE ON public.accommodations
  FOR EACH ROW EXECUTE FUNCTION public.guard_accommodation_ownership();

-- The university's Student Housing unit is the landlord of its own residences: landlord tools follow owns_accommodation.
CREATE OR REPLACE FUNCTION public.owns_accommodation(_accommodation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.accommodations a
    WHERE a.id = _accommodation_id
      AND (
        a.owner_user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.provider_team_members m
          WHERE m.owner_user_id = a.owner_user_id
            AND m.member_user_id = auth.uid()
            AND m.status = 'active'
            AND m.access_level IN ('operations','full')
        )
        OR (a.ownership = 'university' AND a.owner_university_id IS NOT NULL
            AND (public.has_role(auth.uid(), 'university_staff'::app_role) OR public.has_role(auth.uid(), 'campus_admin'::app_role))
            AND public.staff_scope_university(a.owner_university_id)
            AND public.staff_in_department('housing'))
      )
  )
$function$;

-- Overview now says who owns each residence so Student Housing can filter and compare private vs university-owned.
DROP FUNCTION IF EXISTS public.university_accommodation_overview(uuid);
CREATE FUNCTION public.university_accommodation_overview(_university_id uuid)
 RETURNS TABLE(accommodation_id uuid, name text, address text, campus_name text, photos text[], description text, accreditation_status text, beds integer, occupied integer, vacant integer, open_issues integer, issues_this_week integer, overdue_30 integer, ownership text, owner_university_id uuid, landlord_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH accs AS (
    SELECT a.id FROM public.accommodations a JOIN public.campuses c ON c.id = a.campus_id WHERE c.university_id = _university_id
    UNION
    SELECT au.accommodation_id FROM public.accommodation_universities au WHERE au.university_id = _university_id
    UNION
    SELECT a.id FROM public.accommodations a WHERE a.ownership = 'university' AND a.owner_university_id = _university_id
  )
  SELECT a.id, a.name, a.address, c.name, COALESCE(a.photos, '{}')::text[], a.description, a.accreditation_status::text,
    COALESCE((SELECT sum(r.capacity)::int FROM public.rooms r WHERE r.accommodation_id = a.id), 0),
    (SELECT count(*)::int FROM public.allocations al JOIN public.rooms r ON r.id = al.room_id WHERE r.accommodation_id = a.id AND al.status = 'active'),
    GREATEST(COALESCE((SELECT sum(r.capacity)::int FROM public.rooms r WHERE r.accommodation_id = a.id), 0)
      - (SELECT count(*)::int FROM public.allocations al JOIN public.rooms r ON r.id = al.room_id WHERE r.accommodation_id = a.id AND al.status = 'active'), 0),
    (SELECT count(*)::int FROM public.maintenance_requests m WHERE m.accommodation_id = a.id AND m.status IN ('open','assigned','in_progress','awaiting_parts')),
    (SELECT count(*)::int FROM public.maintenance_requests m WHERE m.accommodation_id = a.id AND m.created_at >= now() - interval '7 days'),
    (SELECT count(*)::int FROM public.maintenance_requests m WHERE m.accommodation_id = a.id AND m.status IN ('open','assigned','in_progress','awaiting_parts') AND m.created_at < now() - interval '30 days'),
    a.ownership,
    a.owner_university_id,
    CASE WHEN a.ownership = 'university'
      THEN COALESCE(u.short_code, u.name) || ' Student Housing'
      ELSE COALESCE(NULLIF(a.owner_company, ''), p.full_name) END
  FROM public.accommodations a JOIN accs ON accs.id = a.id
  LEFT JOIN public.campuses c ON c.id = a.campus_id
  LEFT JOIN public.universities u ON u.id = a.owner_university_id
  LEFT JOIN public.profiles p ON p.id = a.owner_user_id
  WHERE public.can_manage_university(_university_id)
  ORDER BY a.name;
$function$;
REVOKE ALL ON FUNCTION public.university_accommodation_overview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.university_accommodation_overview(uuid) TO authenticated, service_role;

-- Staff accommodation is maintained by University (Campus) Maintenance, not Student Housing.
ALTER TABLE public.campus_facilities DROP CONSTRAINT IF EXISTS campus_facilities_institutional_type;
ALTER TABLE public.campus_facilities ADD CONSTRAINT campus_facilities_institutional_type
  CHECK (facility_type IN ('office','admin_block','lecture_hall','library','laboratory','ablution','passage','parking','garden','dining','sports','staff_accommodation'));
ALTER TABLE public.campus_maintenance_issues DROP CONSTRAINT IF EXISTS campus_issues_institutional_zone;
ALTER TABLE public.campus_maintenance_issues ADD CONSTRAINT campus_issues_institutional_zone
  CHECK (zone_type IN ('office','admin_block','lecture_hall','library','laboratory','ablution','passage','parking','garden','dining','sports','staff_accommodation'));