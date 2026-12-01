
-- 1. Notifications table
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL, -- 'accreditation' etc.
  event_type text NOT NULL, -- 'submitted', 'under_review', 'verdict', 'auto_reject', 'remediation_opened'
  title text NOT NULL,
  body text,
  link text,
  metadata jsonb DEFAULT '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, created_at DESC) WHERE read_at IS NULL;
CREATE INDEX idx_notifications_user_created ON public.notifications(user_id, created_at DESC);

GRANT SELECT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own notifications" ON public.notifications
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "Users update own notifications" ON public.notifications
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users delete own notifications" ON public.notifications
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- No INSERT policy: only triggers (SECURITY DEFINER) and service_role insert.

-- 2. Helper: insert notification for a set of user ids
CREATE OR REPLACE FUNCTION public._notify_users(
  _user_ids uuid[], _category text, _event_type text,
  _title text, _body text, _link text, _metadata jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, category, event_type, title, body, link, metadata)
  SELECT uid, _category, _event_type, _title, _body, _link, COALESCE(_metadata, '{}'::jsonb)
  FROM unnest(_user_ids) AS uid
  WHERE uid IS NOT NULL;
END $$;

-- 3. Trigger on accreditation_applications for milestone notifications
CREATE OR REPLACE FUNCTION public.tg_accred_app_notify()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _recipients uuid[];
  _admins uuid[];
  _link text;
  _ref text;
  _acc_name text;
BEGIN
  _link := '/admin/accreditation/' || NEW.id::text;
  _ref := COALESCE(NEW.reference, 'Application');
  SELECT name INTO _acc_name FROM public.accommodations WHERE id = NEW.accommodation_id;

  SELECT array_agg(user_id) INTO _admins FROM public.user_roles WHERE role = 'super_admin';
  _recipients := ARRAY(SELECT DISTINCT unnest(COALESCE(_admins, ARRAY[]::uuid[]) || ARRAY[NEW.created_by]));

  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'submitted' THEN
      PERFORM public._notify_users(_recipients, 'accreditation', 'submitted',
        'Accreditation submitted: ' || _ref,
        COALESCE(_acc_name, 'An accommodation') || ' has been submitted for accreditation review.',
        _link, jsonb_build_object('application_id', NEW.id, 'status', NEW.status));
    ELSIF NEW.status = 'under_review' THEN
      PERFORM public._notify_users(_recipients, 'accreditation', 'under_review',
        'Under review: ' || _ref,
        COALESCE(_acc_name, 'Application') || ' is now under review.',
        _link, jsonb_build_object('application_id', NEW.id, 'status', NEW.status));
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.pass_status IS DISTINCT FROM OLD.pass_status AND NEW.pass_status IS NOT NULL THEN
    IF NEW.has_critical_failure AND NEW.pass_status = 'reject' THEN
      PERFORM public._notify_users(_recipients, 'accreditation', 'auto_reject',
        'Auto-rejected (critical failure): ' || _ref,
        'A critical criterion scored 0. The application has been auto-rejected.',
        _link, jsonb_build_object('application_id', NEW.id, 'total_score', NEW.total_score));
    ELSE
      PERFORM public._notify_users(_recipients, 'accreditation', 'verdict',
        'Verdict issued (' || NEW.pass_status || '): ' || _ref,
        'Result: ' || upper(NEW.pass_status) || ' at ' || COALESCE(NEW.total_score::text, '0') || '%.',
        _link, jsonb_build_object('application_id', NEW.id, 'pass_status', NEW.pass_status, 'total_score', NEW.total_score));
    END IF;
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER tg_accred_app_notify
AFTER UPDATE ON public.accreditation_applications
FOR EACH ROW EXECUTE FUNCTION public.tg_accred_app_notify();

-- 4. Trigger on remediations for resubmission-requested notifications
CREATE OR REPLACE FUNCTION public.tg_accred_remediation_notify()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _app record;
  _recipients uuid[];
  _admins uuid[];
  _link text;
  _ref text;
BEGIN
  SELECT * INTO _app FROM public.accreditation_applications WHERE id = NEW.application_id;
  IF _app IS NULL THEN RETURN NEW; END IF;

  _link := '/admin/accreditation/' || _app.id::text;
  _ref := COALESCE(_app.reference, 'Application');

  SELECT array_agg(user_id) INTO _admins FROM public.user_roles WHERE role = 'super_admin';
  _recipients := ARRAY(SELECT DISTINCT unnest(COALESCE(_admins, ARRAY[]::uuid[]) || ARRAY[_app.created_by]));

  IF TG_OP = 'INSERT' THEN
    PERFORM public._notify_users(_recipients, 'accreditation', 'remediation_opened',
      'Remediation opened: ' || _ref,
      'A remediation plan was opened. Resubmission due ' || COALESCE(NEW.resubmission_date::text, 'TBD') || '.',
      _link, jsonb_build_object('remediation_id', NEW.id, 'application_id', NEW.application_id));
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'submitted' THEN
    PERFORM public._notify_users(_recipients, 'accreditation', 'resubmission_requested',
      'Resubmission received: ' || _ref,
      'Remediation resubmitted for re-inspection.',
      _link, jsonb_build_object('remediation_id', NEW.id, 'application_id', NEW.application_id));
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER tg_accred_remediation_notify
AFTER INSERT OR UPDATE ON public.accreditation_remediations
FOR EACH ROW EXECUTE FUNCTION public.tg_accred_remediation_notify();
