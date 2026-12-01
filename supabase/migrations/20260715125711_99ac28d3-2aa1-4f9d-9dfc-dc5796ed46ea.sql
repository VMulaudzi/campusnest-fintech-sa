
-- Bed label columns (nullable = "whole room / not applicable")
ALTER TABLE public.room_assets ADD COLUMN IF NOT EXISTS bed_label text
  CHECK (bed_label IS NULL OR bed_label ~ '^[A-D]$');
ALTER TABLE public.allocations ADD COLUMN IF NOT EXISTS bed_label text
  CHECK (bed_label IS NULL OR bed_label ~ '^[A-D]$');
ALTER TABLE public.asset_verifications ADD COLUMN IF NOT EXISTS bed_label text
  CHECK (bed_label IS NULL OR bed_label ~ '^[A-D]$');
ALTER TABLE public.asset_verification_items ADD COLUMN IF NOT EXISTS bed_label text
  CHECK (bed_label IS NULL OR bed_label ~ '^[A-D]$');

-- Strengthen the double-booking guard so the same bed can't be double-booked
CREATE OR REPLACE FUNCTION public.tg_prevent_double_booking()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _cap int; _overlap_count int; _bed_conflict int;
BEGIN
  IF NEW.status NOT IN ('pending','active') THEN RETURN NEW; END IF;
  SELECT capacity INTO _cap FROM public.rooms WHERE id = NEW.room_id;
  IF _cap IS NULL THEN RAISE EXCEPTION 'Room not found'; END IF;

  -- Capacity check (any overlapping active/pending allocations)
  SELECT COUNT(*) INTO _overlap_count
  FROM public.allocations
  WHERE room_id = NEW.room_id
    AND id <> COALESCE(NEW.id, gen_random_uuid())
    AND status IN ('pending','active')
    AND lease_start <= NEW.lease_end
    AND lease_end >= NEW.lease_start;
  IF _overlap_count >= _cap THEN
    RAISE EXCEPTION 'Room is fully booked for the requested dates (capacity: %, overlapping allocations: %)', _cap, _overlap_count;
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
      RAISE EXCEPTION 'Bed % in this room is already allocated for the requested dates', NEW.bed_label;
    END IF;
  END IF;

  RETURN NEW;
END $$;
