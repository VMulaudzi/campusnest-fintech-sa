
-- 1. Accommodations: add owner_company column for #5
ALTER TABLE public.accommodations ADD COLUMN IF NOT EXISTS owner_company text;

-- 2. Fix security findings + broken policies
DROP POLICY IF EXISTS "scores writable by authed" ON public.accreditation_scores;
DROP POLICY IF EXISTS "scores readable by authed" ON public.accreditation_scores;

DROP POLICY IF EXISTS "student creates own acknowledgement" ON public.verification_acknowledgements;
CREATE POLICY "student creates own acknowledgement"
ON public.verification_acknowledgements FOR INSERT
TO authenticated
WITH CHECK (
  is_student_owner(student_id)
  AND student_id = current_student_id()
  AND EXISTS (
    SELECT 1 FROM public.asset_verifications v
    JOIN public.allocations a ON a.id = v.allocation_id
    WHERE v.id = verification_acknowledgements.verification_id
      AND a.student_id = verification_acknowledgements.student_id
  )
);

-- 3. Fix #3 portal maintenance list: relax view policy so student-role reports with
-- matching reporter_contact are visible even when student_id link is missing.
DROP POLICY IF EXISTS "reps and staff view own reported maintenance" ON public.maintenance_requests;
CREATE POLICY "own reported maintenance visible to reporter"
ON public.maintenance_requests FOR SELECT
TO authenticated
USING (
  reporter_contact IS NOT NULL
  AND lower(reporter_contact) = lower((SELECT email FROM auth.users WHERE id = auth.uid())::text)
);

-- 4. Trigger for #1 — auto-create maintenance request from failed condition on
-- verification items (poor / damaged / missing).
CREATE OR REPLACE FUNCTION public.tg_verification_item_to_maintenance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _alloc record;
  _cat maintenance_category;
  _title text;
  _asset text := lower(NEW.asset_name);
  _cond text := NEW.condition::text;
BEGIN
  IF _cond NOT IN ('poor','damaged','missing') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.condition::text = _cond THEN RETURN NEW; END IF;

  SELECT a.id AS allocation_id, a.student_id, a.room_id, r.accommodation_id
    INTO _alloc
    FROM public.asset_verifications v
    JOIN public.allocations a ON a.id = v.allocation_id
    JOIN public.rooms r ON r.id = a.room_id
   WHERE v.id = NEW.verification_id;

  IF _alloc.accommodation_id IS NULL THEN RETURN NEW; END IF;

  -- Naive category mapping from asset name
  _cat := CASE
    WHEN _asset ~ '(plug|switch|light|lamp|geyser element|electric)' THEN 'electrical'::maintenance_category
    WHEN _asset ~ '(tap|toilet|basin|shower|sink|pipe|drain|leak)' THEN 'plumbing'::maintenance_category
    WHEN _asset ~ '(geyser|kettle|heater|boiler)' THEN 'hot_water'::maintenance_category
    WHEN _asset ~ '(door|window|lock|hinge|handle)' THEN 'doors_windows'::maintenance_category
    WHEN _asset ~ '(fridge|stove|microwave|oven|washing)' THEN 'appliances'::maintenance_category
    WHEN _asset ~ '(bed|desk|chair|wardrobe|cupboard|shelf|table)' THEN 'carpentry'::maintenance_category
    ELSE 'other'::maintenance_category
  END;

  _title := 'Verification: ' || NEW.asset_name || ' (' || _cond || ')';

  -- Avoid duplicates: skip if an open/assigned/in-progress ticket already exists
  -- for the same room and asset title.
  IF EXISTS (
    SELECT 1 FROM public.maintenance_requests m
     WHERE m.room_id IS NOT DISTINCT FROM _alloc.room_id
       AND m.title = _title
       AND m.status IN ('open','assigned','in_progress')
  ) THEN RETURN NEW; END IF;

  INSERT INTO public.maintenance_requests
    (accommodation_id, room_id, student_id, title, description, priority, status,
     category, area_type, reporter_role, reporter_name, reporter_contact)
  VALUES (
    _alloc.accommodation_id, _alloc.room_id, _alloc.student_id,
    _title,
    'Auto-created from asset verification. Condition: ' || _cond ||
      CASE WHEN NEW.remarks IS NOT NULL AND NEW.remarks <> '' THEN E'\nRemarks: ' || NEW.remarks ELSE '' END,
    CASE WHEN _cond = 'missing' THEN 'high'::maintenance_priority
         WHEN _cond = 'damaged' THEN 'high'::maintenance_priority
         ELSE 'medium'::maintenance_priority END,
    'open'::maintenance_status,
    _cat, 'room'::maintenance_area_type,
    'staff'::maintenance_reporter_role,
    'Asset verification',
    COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), 'system@grow-link.local')
  );

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS tg_verif_item_to_maint_ins ON public.asset_verification_items;
CREATE TRIGGER tg_verif_item_to_maint_ins
AFTER INSERT ON public.asset_verification_items
FOR EACH ROW EXECUTE FUNCTION public.tg_verification_item_to_maintenance();

DROP TRIGGER IF EXISTS tg_verif_item_to_maint_upd ON public.asset_verification_items;
CREATE TRIGGER tg_verif_item_to_maint_upd
AFTER UPDATE OF condition ON public.asset_verification_items
FOR EACH ROW EXECUTE FUNCTION public.tg_verification_item_to_maintenance();
