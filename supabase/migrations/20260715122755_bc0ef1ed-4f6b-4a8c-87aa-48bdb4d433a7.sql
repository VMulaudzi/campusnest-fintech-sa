
-- Applications
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS reason_code text,
  ADD COLUMN IF NOT EXISTS screening_notes text,
  ADD COLUMN IF NOT EXISTS preferred_campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS priority_score integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- Application audit events
CREATE TABLE IF NOT EXISTS public.application_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  from_status public.application_status,
  to_status public.application_status,
  note text,
  reason_code text,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS application_events_app_idx ON public.application_events(application_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.application_events TO authenticated;
GRANT ALL ON public.application_events TO service_role;
ALTER TABLE public.application_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "app events readable by authed" ON public.application_events;
CREATE POLICY "app events readable by authed" ON public.application_events
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "app events managed by super_admin" ON public.application_events;
CREATE POLICY "app events managed by super_admin" ON public.application_events
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE OR REPLACE FUNCTION public.tg_application_status_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.application_events (application_id, from_status, to_status, note, actor_user_id, actor_email)
    VALUES (NEW.id, NULL, NEW.status, 'Application submitted', auth.uid(), public._actor_email());
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.application_events (application_id, from_status, to_status, note, reason_code, actor_user_id, actor_email)
    VALUES (NEW.id, OLD.status, NEW.status, NEW.screening_notes, NEW.reason_code, auth.uid(), public._actor_email());
    NEW.reviewed_at := now();
    NEW.reviewed_by := auth.uid();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tg_application_status_audit ON public.applications;
CREATE TRIGGER tg_application_status_audit
  BEFORE INSERT OR UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.tg_application_status_audit();

-- Allocations
ALTER TABLE public.allocations
  ADD COLUMN IF NOT EXISTS ended_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS end_reason text,
  ADD COLUMN IF NOT EXISTS notes text;

CREATE INDEX IF NOT EXISTS allocations_room_dates_idx
  ON public.allocations(room_id, lease_start, lease_end)
  WHERE status IN ('pending','active');

CREATE OR REPLACE FUNCTION public.tg_prevent_double_booking()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _cap int; _overlap_count int;
BEGIN
  IF NEW.status NOT IN ('pending','active') THEN RETURN NEW; END IF;
  SELECT capacity INTO _cap FROM public.rooms WHERE id = NEW.room_id;
  IF _cap IS NULL THEN RAISE EXCEPTION 'Room not found'; END IF;
  SELECT COUNT(*) INTO _overlap_count
  FROM public.allocations
  WHERE room_id = NEW.room_id
    AND id <> COALESCE(NEW.id, gen_random_uuid())
    AND status IN ('pending','active')
    AND lease_start <= NEW.lease_end
    AND lease_end >= NEW.lease_start;
  IF _overlap_count >= _cap THEN
    RAISE EXCEPTION 'Room is fully booked for the requested dates (capacity: %, overlapping active/pending allocations: %)', _cap, _overlap_count;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tg_prevent_double_booking ON public.allocations;
CREATE TRIGGER tg_prevent_double_booking
  BEFORE INSERT OR UPDATE ON public.allocations
  FOR EACH ROW EXECUTE FUNCTION public.tg_prevent_double_booking();

CREATE OR REPLACE FUNCTION public.tg_allocation_status_stamp()
RETURNS trigger LANGUAGE plpgsql SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'ended' AND NEW.ended_at IS NULL THEN NEW.ended_at := now(); END IF;
    IF NEW.status = 'cancelled' AND NEW.cancelled_at IS NULL THEN NEW.cancelled_at := now(); END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tg_allocation_status_stamp ON public.allocations;
CREATE TRIGGER tg_allocation_status_stamp
  BEFORE UPDATE ON public.allocations
  FOR EACH ROW EXECUTE FUNCTION public.tg_allocation_status_stamp();

CREATE OR REPLACE FUNCTION public.expire_lapsed_allocations()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _n int;
BEGIN
  WITH upd AS (
    UPDATE public.allocations
    SET status = 'ended', ended_at = now(), end_reason = COALESCE(end_reason, 'Lease term ended')
    WHERE status = 'active' AND lease_end < current_date
    RETURNING id
  )
  SELECT count(*) INTO _n FROM upd;
  RETURN _n;
END $$;
