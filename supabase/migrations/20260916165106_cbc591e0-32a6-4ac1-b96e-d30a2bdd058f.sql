CREATE TABLE public.internet_speed_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  room_id uuid REFERENCES public.rooms(id) ON DELETE SET NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  tested_by uuid NOT NULL DEFAULT auth.uid(),
  tester_role text NOT NULL DEFAULT 'student' CHECK (tester_role IN ('student','provider','staff')),
  download_mbps numeric(10,2) NOT NULL CHECK (download_mbps >= 0 AND download_mbps <= 10000),
  upload_mbps numeric(10,2) CHECK (upload_mbps >= 0 AND upload_mbps <= 10000),
  latency_ms numeric(10,2) CHECK (latency_ms >= 0 AND latency_ms <= 60000),
  jitter_ms numeric(10,2) CHECK (jitter_ms >= 0 AND jitter_ms <= 60000),
  packet_loss_pct numeric(5,2) CHECK (packet_loss_pct >= 0 AND packet_loss_pct <= 100),
  connection_type text NOT NULL DEFAULT 'wifi' CHECK (connection_type IN ('wifi','ethernet','mobile')),
  location_note text,
  device_label text,
  network_provider text,
  source text NOT NULL DEFAULT 'in_app' CHECK (source IN ('in_app','manual')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_internet_speed_tests_acc_time ON public.internet_speed_tests (accommodation_id, created_at DESC);
CREATE INDEX idx_internet_speed_tests_tester ON public.internet_speed_tests (tested_by, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.internet_speed_tests TO authenticated;
GRANT ALL ON public.internet_speed_tests TO service_role;

ALTER TABLE public.internet_speed_tests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own speed tests visible"
  ON public.internet_speed_tests FOR SELECT TO authenticated
  USING (tested_by = auth.uid());

CREATE POLICY "provider reads own building speed tests"
  ON public.internet_speed_tests FOR SELECT TO authenticated
  USING (public.owns_accommodation(accommodation_id));

CREATE POLICY "institution staff read their building speed tests"
  ON public.internet_speed_tests FOR SELECT TO authenticated
  USING (public.staff_sees_accommodation(accommodation_id) OR public.is_portfolio_admin());

CREATE POLICY "residents providers and staff record speed tests"
  ON public.internet_speed_tests FOR INSERT TO authenticated
  WITH CHECK (
    tested_by = auth.uid()
    AND (
      public.is_resident_of(accommodation_id, room_id)
      OR public.owns_accommodation(accommodation_id)
      OR public.staff_sees_accommodation(accommodation_id)
      OR public.is_portfolio_admin()
    )
  );

CREATE POLICY "tester or admin edits speed tests"
  ON public.internet_speed_tests FOR UPDATE TO authenticated
  USING (tested_by = auth.uid() OR public.is_portfolio_admin())
  WITH CHECK (tested_by = auth.uid() OR public.is_portfolio_admin());

CREATE POLICY "tester or admin removes speed tests"
  ON public.internet_speed_tests FOR DELETE TO authenticated
  USING (tested_by = auth.uid() OR public.is_portfolio_admin());

CREATE TRIGGER trg_internet_speed_tests_updated_at
  BEFORE UPDATE ON public.internet_speed_tests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();