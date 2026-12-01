CREATE TABLE public.internet_speed_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE CASCADE,
  target_download_mbps numeric NOT NULL DEFAULT 10,
  interval_minutes integer NOT NULL DEFAULT 10,
  min_tests integer NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX internet_speed_targets_accommodation_key
  ON public.internet_speed_targets (accommodation_id)
  WHERE accommodation_id IS NOT NULL;
CREATE UNIQUE INDEX internet_speed_targets_default_key
  ON public.internet_speed_targets ((accommodation_id IS NULL))
  WHERE accommodation_id IS NULL;

CREATE TABLE public.internet_speed_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL,
  window_end timestamptz NOT NULL,
  interval_minutes integer NOT NULL,
  target_download_mbps numeric NOT NULL,
  measured_download_mbps numeric NOT NULL,
  tests_counted integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open',
  resolved_at timestamptz,
  resolved_by uuid,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX internet_speed_alerts_window_key
  ON public.internet_speed_alerts (accommodation_id, window_start, interval_minutes);
CREATE INDEX internet_speed_alerts_status_idx
  ON public.internet_speed_alerts (accommodation_id, status, window_start DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.internet_speed_targets TO authenticated;
GRANT ALL ON public.internet_speed_targets TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.internet_speed_alerts TO authenticated;
GRANT ALL ON public.internet_speed_alerts TO service_role;

ALTER TABLE public.internet_speed_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.internet_speed_alerts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Targets readable by residence audiences"
  ON public.internet_speed_targets FOR SELECT TO authenticated
  USING (
    accommodation_id IS NULL
    OR public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'grow_link_admin')
    OR public.owns_accommodation(accommodation_id)
    OR public.staff_sees_accommodation(accommodation_id)
  );

CREATE POLICY "Targets managed by admins and housing staff"
  ON public.internet_speed_targets FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'grow_link_admin')
    OR (accommodation_id IS NOT NULL AND public.staff_sees_accommodation(accommodation_id))
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'grow_link_admin')
    OR (accommodation_id IS NOT NULL AND public.staff_sees_accommodation(accommodation_id))
  );

CREATE POLICY "Alerts readable by residence audiences"
  ON public.internet_speed_alerts FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'grow_link_admin')
    OR public.owns_accommodation(accommodation_id)
    OR public.staff_sees_accommodation(accommodation_id)
  );

CREATE POLICY "Alerts written by residence audiences"
  ON public.internet_speed_alerts FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'grow_link_admin')
    OR public.owns_accommodation(accommodation_id)
    OR public.staff_sees_accommodation(accommodation_id)
  );

CREATE POLICY "Alerts updated by residence audiences"
  ON public.internet_speed_alerts FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'grow_link_admin')
    OR public.owns_accommodation(accommodation_id)
    OR public.staff_sees_accommodation(accommodation_id)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'manager')
    OR public.has_role(auth.uid(), 'grow_link_admin')
    OR public.owns_accommodation(accommodation_id)
    OR public.staff_sees_accommodation(accommodation_id)
  );

CREATE TRIGGER update_internet_speed_targets_updated_at
  BEFORE UPDATE ON public.internet_speed_targets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_internet_speed_alerts_updated_at
  BEFORE UPDATE ON public.internet_speed_alerts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.internet_speed_targets (accommodation_id, target_download_mbps, interval_minutes, notes)
VALUES (NULL, 10, 10, 'Default target: at least 10 Mbps in every 10 minute interval.');