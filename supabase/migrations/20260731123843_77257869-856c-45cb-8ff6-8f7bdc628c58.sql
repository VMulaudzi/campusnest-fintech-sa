CREATE TABLE public.allocation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_id uuid,
  student_id uuid,
  room_id uuid,
  application_id uuid,
  action text NOT NULL,
  summary text,
  from_status text,
  to_status text,
  bed_label text,
  lease_start date,
  lease_end date,
  monthly_rate numeric,
  old_value jsonb,
  new_value jsonb,
  actor_user_id uuid,
  actor_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX allocation_events_allocation_idx ON public.allocation_events (allocation_id, created_at DESC);
CREATE INDEX allocation_events_created_idx ON public.allocation_events (created_at DESC);
CREATE INDEX allocation_events_student_idx ON public.allocation_events (student_id, created_at DESC);

GRANT SELECT ON public.allocation_events TO authenticated;
GRANT ALL ON public.allocation_events TO service_role;

ALTER TABLE public.allocation_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read allocation history"
ON public.allocation_events FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'manager')
  OR public.has_role(auth.uid(), 'campus_admin')
  OR public.has_role(auth.uid(), 'finance_officer')
);

CREATE OR REPLACE FUNCTION public.tg_allocation_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _actor uuid := auth.uid();
  _email text := public._actor_email();
  _room text;
  _summary text;
  _action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT r.room_number INTO _room FROM public.rooms r WHERE r.id = NEW.room_id;
    _summary := 'Allocated to room ' || COALESCE(_room, '?') ||
                COALESCE('-' || NEW.bed_label, '') ||
                ' (' || NEW.lease_start::text || ' → ' || NEW.lease_end::text || ')';
    INSERT INTO public.allocation_events
      (allocation_id, student_id, room_id, application_id, action, summary, to_status,
       bed_label, lease_start, lease_end, monthly_rate, new_value, actor_user_id, actor_email)
    VALUES (NEW.id, NEW.student_id, NEW.room_id, NEW.application_id, 'allocated', _summary, NEW.status::text,
            NEW.bed_label, NEW.lease_start, NEW.lease_end, NEW.monthly_rate,
            to_jsonb(NEW), _actor, _email);
    RETURN NEW;

  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      _action := 'status_changed';
      _summary := 'Allocation status ' || OLD.status::text || ' → ' || NEW.status::text;
    ELSIF NEW.room_id IS DISTINCT FROM OLD.room_id OR NEW.bed_label IS DISTINCT FROM OLD.bed_label THEN
      SELECT r.room_number INTO _room FROM public.rooms r WHERE r.id = NEW.room_id;
      _action := 'room_changed';
      _summary := 'Moved to room ' || COALESCE(_room, '?') || COALESCE('-' || NEW.bed_label, '');
    ELSIF NEW.lease_start IS DISTINCT FROM OLD.lease_start OR NEW.lease_end IS DISTINCT FROM OLD.lease_end THEN
      _action := 'lease_changed';
      _summary := 'Lease period changed to ' || NEW.lease_start::text || ' → ' || NEW.lease_end::text;
    ELSIF NEW.monthly_rate IS DISTINCT FROM OLD.monthly_rate THEN
      _action := 'rate_changed';
      _summary := 'Monthly rate changed from ' || COALESCE(OLD.monthly_rate::text,'—') || ' to ' || COALESCE(NEW.monthly_rate::text,'—');
    ELSE
      RETURN NEW;
    END IF;

    INSERT INTO public.allocation_events
      (allocation_id, student_id, room_id, application_id, action, summary, from_status, to_status,
       bed_label, lease_start, lease_end, monthly_rate, old_value, new_value, actor_user_id, actor_email)
    VALUES (NEW.id, NEW.student_id, NEW.room_id, NEW.application_id, _action, _summary,
            OLD.status::text, NEW.status::text, NEW.bed_label, NEW.lease_start, NEW.lease_end, NEW.monthly_rate,
            to_jsonb(OLD), to_jsonb(NEW), _actor, _email);
    RETURN NEW;

  ELSE
    INSERT INTO public.allocation_events
      (allocation_id, student_id, room_id, application_id, action, summary, from_status,
       bed_label, lease_start, lease_end, monthly_rate, old_value, actor_user_id, actor_email)
    VALUES (OLD.id, OLD.student_id, OLD.room_id, OLD.application_id, 'deleted',
            'Allocation deleted', OLD.status::text, OLD.bed_label, OLD.lease_start, OLD.lease_end,
            OLD.monthly_rate, to_jsonb(OLD), _actor, _email);
    RETURN OLD;
  END IF;
END $$;

CREATE TRIGGER tg_allocation_audit
AFTER INSERT OR UPDATE OR DELETE ON public.allocations
FOR EACH ROW EXECUTE FUNCTION public.tg_allocation_audit();