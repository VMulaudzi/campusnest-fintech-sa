CREATE OR REPLACE FUNCTION public.tg_prevent_double_booking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _cap int; _overlap_count int; _bed_conflict int; _student_conflict int; _room_no text;
BEGIN
  IF NEW.status NOT IN ('pending','active') THEN RETURN NEW; END IF;

  SELECT capacity, room_number INTO _cap, _room_no FROM public.rooms WHERE id = NEW.room_id;
  IF _cap IS NULL THEN RAISE EXCEPTION 'Room not found'; END IF;

  IF NEW.lease_end < NEW.lease_start THEN
    RAISE EXCEPTION 'Lease end date must be on or after the lease start date';
  END IF;

  -- Shared rooms must always name the bed, otherwise two students could share one bed
  IF _cap > 1 AND (NEW.bed_label IS NULL OR btrim(NEW.bed_label) = '') THEN
    RAISE EXCEPTION 'Room % is shared (capacity %) — a bed label (A/B/…) is required', _room_no, _cap;
  END IF;

  -- Capacity check (any overlapping active/pending allocations)
  SELECT COUNT(*) INTO _overlap_count
  FROM public.allocations
  WHERE room_id = NEW.room_id
    AND id <> COALESCE(NEW.id, gen_random_uuid())
    AND status IN ('pending','active')
    AND lease_start <= NEW.lease_end
    AND lease_end >= NEW.lease_start;
  IF _overlap_count >= _cap THEN
    RAISE EXCEPTION 'Room % is fully booked for the requested dates (capacity: %, overlapping allocations: %)', _room_no, _cap, _overlap_count;
  END IF;

  -- Bed-level check: same bed_label cannot be double-booked in the same room
  IF NEW.bed_label IS NOT NULL THEN
    SELECT COUNT(*) INTO _bed_conflict
    FROM public.allocations
    WHERE room_id = NEW.room_id
      AND bed_label = NEW.bed_label
      AND id <> COALESCE(NEW.id, gen_random_uuid())
      AND status IN ('pending','active')
      AND lease_start <= NEW.lease_end
      AND lease_end >= NEW.lease_start;
    IF _bed_conflict > 0 THEN
      RAISE EXCEPTION 'Bed % in room % is already allocated for the requested dates', NEW.bed_label, _room_no;
    END IF;
  END IF;

  -- A student cannot hold two overlapping leases
  SELECT COUNT(*) INTO _student_conflict
  FROM public.allocations
  WHERE student_id = NEW.student_id
    AND id <> COALESCE(NEW.id, gen_random_uuid())
    AND status IN ('pending','active')
    AND lease_start <= NEW.lease_end
    AND lease_end >= NEW.lease_start;
  IF _student_conflict > 0 THEN
    RAISE EXCEPTION 'This student already has an active lease overlapping the requested dates';
  END IF;

  RETURN NEW;
END $function$;