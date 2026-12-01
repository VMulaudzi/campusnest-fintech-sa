CREATE TABLE public.thrive_risk_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id uuid NOT NULL REFERENCES public.support_programmes(id) ON DELETE CASCADE,
  assessment_id uuid REFERENCES public.progression_assessments(id) ON DELETE SET NULL,
  band text NOT NULL,
  risk_band text,
  pass_probability numeric,
  status text NOT NULL DEFAULT 'open',
  advisor text,
  assigned_to uuid,
  playbook jsonb NOT NULL DEFAULT '[]'::jsonb,
  required_followups integer NOT NULL DEFAULT 1,
  respond_by date,
  acknowledged_at timestamptz,
  acknowledged_by uuid,
  escalated boolean NOT NULL DEFAULT false,
  escalated_at timestamptz,
  closure_note text,
  closed_at timestamptz,
  closed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT thrive_alert_band_chk CHECK (band IN ('green','amber','red')),
  CONSTRAINT thrive_alert_status_chk CHECK (status IN ('open','acknowledged','in_progress','closed'))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.thrive_risk_alerts TO authenticated;
GRANT ALL ON public.thrive_risk_alerts TO service_role;
ALTER TABLE public.thrive_risk_alerts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff manage thrive alerts" ON public.thrive_risk_alerts
  FOR ALL TO authenticated USING (public.can_manage_support()) WITH CHECK (public.can_manage_support());
CREATE POLICY "Partners view thrive alerts" ON public.thrive_risk_alerts
  FOR SELECT TO authenticated USING (public.can_view_support());
CREATE POLICY "Students view own thrive alerts" ON public.thrive_risk_alerts
  FOR SELECT TO authenticated USING (public.owns_support_programme(programme_id));

CREATE INDEX thrive_risk_alerts_programme_idx ON public.thrive_risk_alerts(programme_id);
CREATE INDEX thrive_risk_alerts_status_idx ON public.thrive_risk_alerts(status, band);

CREATE TABLE public.thrive_alert_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id uuid NOT NULL REFERENCES public.thrive_risk_alerts(id) ON DELETE CASCADE,
  action_type text NOT NULL,
  occurred_on date NOT NULL DEFAULT CURRENT_DATE,
  summary text NOT NULL,
  student_present boolean NOT NULL DEFAULT true,
  next_step text,
  evidence_url text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT thrive_followup_action_chk CHECK (action_type IN ('call','meeting','campus_visit','online_session','referral','academic_plan','wellness_check','guardian_contact','other')),
  CONSTRAINT thrive_followup_summary_chk CHECK (char_length(btrim(summary)) >= 20)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.thrive_alert_followups TO authenticated;
GRANT ALL ON public.thrive_alert_followups TO service_role;
ALTER TABLE public.thrive_alert_followups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff manage thrive followups" ON public.thrive_alert_followups
  FOR ALL TO authenticated USING (public.can_manage_support()) WITH CHECK (public.can_manage_support());
CREATE POLICY "Partners view thrive followups" ON public.thrive_alert_followups
  FOR SELECT TO authenticated USING (public.can_view_support());
CREATE POLICY "Students view own thrive followups" ON public.thrive_alert_followups
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.thrive_risk_alerts a
    WHERE a.id = thrive_alert_followups.alert_id AND public.owns_support_programme(a.programme_id)
  ));

CREATE INDEX thrive_alert_followups_alert_idx ON public.thrive_alert_followups(alert_id);

CREATE TRIGGER thrive_risk_alerts_updated_at BEFORE UPDATE ON public.thrive_risk_alerts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER thrive_alert_followups_updated_at BEFORE UPDATE ON public.thrive_alert_followups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Map the prognosis risk band onto the Thrive Green / Amber / Red bands.
CREATE OR REPLACE FUNCTION public.thrive_band(_risk_band text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE lower(coalesce(_risk_band, 'moderate'))
    WHEN 'low' THEN 'green'
    WHEN 'moderate' THEN 'amber'
    ELSE 'red'
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.thrive_band(text) FROM anon;

-- Open a risk alert with the advisor playbook whenever an assessment is saved.
CREATE OR REPLACE FUNCTION public.tg_thrive_open_alert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_band text := public.thrive_band(NEW.risk_band);
  v_playbook jsonb;
  v_required integer;
  v_days integer;
  v_programme public.support_programmes%ROWTYPE;
  v_alert_id uuid;
  v_student_name text;
  v_recipients uuid[];
BEGIN
  SELECT * INTO v_programme FROM public.support_programmes WHERE id = NEW.programme_id;

  IF v_band = 'red' THEN
    v_required := 3; v_days := 2;
    v_playbook := '["Advisor calls the student within 48 hours","Face-to-face or online crisis session with the Student Success Advisor","Academic recovery plan agreed with the faculty or tutor","Wellness and financial screening; refer to counselling where needed","Notify the funder and guardian where consent allows","Weekly check-ins until the band improves"]'::jsonb;
  ELSIF v_band = 'amber' THEN
    v_required := 2; v_days := 7;
    v_playbook := '["Advisor contacts the student within 7 days","Review marks, attendance and submissions for the term","Agree two corrective study actions with due dates","Refer to tutoring or study-skills support","Re-assess at the next quarterly visit"]'::jsonb;
  ELSE
    v_required := 1; v_days := 30;
    v_playbook := '["Confirm the student is on track at the next quarterly touchpoint","Log a short affirmation and career or Nexus nudge","Encourage Nexus opportunities aligned to the qualification"]'::jsonb;
  END IF;

  INSERT INTO public.thrive_risk_alerts (
    programme_id, assessment_id, band, risk_band, pass_probability,
    advisor, playbook, required_followups, respond_by
  ) VALUES (
    NEW.programme_id, NEW.id, v_band, NEW.risk_band, NEW.pass_probability,
    v_programme.support_officer, v_playbook, v_required,
    (coalesce(NEW.assessed_on, CURRENT_DATE) + v_days)
  ) RETURNING id INTO v_alert_id;

  SELECT trim(coalesce(s.first_name,'') || ' ' || coalesce(s.last_name,''))
    INTO v_student_name
  FROM public.students s WHERE s.id = v_programme.student_id;

  SELECT array_agg(DISTINCT ur.user_id) INTO v_recipients
  FROM public.user_roles ur
  WHERE ur.role IN ('super_admin','university_staff');

  IF v_recipients IS NOT NULL THEN
    PERFORM public._notify_users(
      v_recipients,
      'thrive',
      'thrive_risk_alert',
      upper(v_band) || ' risk alert — ' || coalesce(nullif(v_student_name,''), 'funded student'),
      'A Grow-Link Thrive ' || v_band || ' alert was opened. Respond by ' ||
        to_char(coalesce(NEW.assessed_on, CURRENT_DATE) + v_days, 'DD Mon YYYY') || '.',
      '/admin/thrive-alerts',
      jsonb_build_object('alert_id', v_alert_id, 'band', v_band, 'programme_id', NEW.programme_id)
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_thrive_open_alert() FROM anon, authenticated;

CREATE TRIGGER thrive_open_alert AFTER INSERT ON public.progression_assessments
  FOR EACH ROW EXECUTE FUNCTION public.tg_thrive_open_alert();

-- Require documented follow-ups plus a closure note before an alert can close.
CREATE OR REPLACE FUNCTION public.tg_thrive_guard_close()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_count integer;
BEGIN
  IF NEW.status = 'closed' AND coalesce(OLD.status, '') <> 'closed' THEN
    SELECT count(*) INTO v_count FROM public.thrive_alert_followups f WHERE f.alert_id = NEW.id;
    IF v_count < NEW.required_followups THEN
      RAISE EXCEPTION 'This % alert needs % documented follow-up(s) before it can be closed (% recorded).',
        NEW.band, NEW.required_followups, v_count;
    END IF;
    IF coalesce(btrim(NEW.closure_note), '') = '' THEN
      RAISE EXCEPTION 'Record a closure note describing the outcome before closing this alert.';
    END IF;
    NEW.closed_at := coalesce(NEW.closed_at, now());
    NEW.closed_by := coalesce(NEW.closed_by, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_thrive_guard_close() FROM anon, authenticated;

CREATE TRIGGER thrive_guard_close BEFORE UPDATE ON public.thrive_risk_alerts
  FOR EACH ROW EXECUTE FUNCTION public.tg_thrive_guard_close();

-- Move an alert forward and flag late responses when a follow-up is documented.
CREATE OR REPLACE FUNCTION public.tg_thrive_followup_progress()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.thrive_risk_alerts a
  SET status = CASE WHEN a.status = 'closed' THEN a.status ELSE 'in_progress' END,
      acknowledged_at = coalesce(a.acknowledged_at, now()),
      acknowledged_by = coalesce(a.acknowledged_by, auth.uid()),
      escalated = a.escalated OR (a.band IN ('red','amber') AND a.respond_by IS NOT NULL AND NEW.occurred_on > a.respond_by),
      escalated_at = CASE
        WHEN a.escalated THEN a.escalated_at
        WHEN a.band IN ('red','amber') AND a.respond_by IS NOT NULL AND NEW.occurred_on > a.respond_by THEN now()
        ELSE a.escalated_at END
  WHERE a.id = NEW.alert_id;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_thrive_followup_progress() FROM anon, authenticated;

CREATE TRIGGER thrive_followup_progress AFTER INSERT ON public.thrive_alert_followups
  FOR EACH ROW EXECUTE FUNCTION public.tg_thrive_followup_progress();