CREATE TABLE public.admin_action_log (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  area TEXT NOT NULL CHECK (area IN ('enquiry','payment_request')),
  record_id UUID NOT NULL,
  record_label TEXT,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_admin_action_log_area_created ON public.admin_action_log (area, created_at DESC);
CREATE INDEX idx_admin_action_log_record ON public.admin_action_log (record_id);

GRANT SELECT ON public.admin_action_log TO authenticated;
GRANT ALL ON public.admin_action_log TO service_role;

ALTER TABLE public.admin_action_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super admin reads action log"
  ON public.admin_action_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "finance reads payment action log"
  ON public.admin_action_log FOR SELECT TO authenticated
  USING (
    area = 'payment_request'
    AND (
      public.has_role(auth.uid(), 'finance_officer')
      OR public.has_role(auth.uid(), 'manager')
      OR public.has_role(auth.uid(), 'payment_approver')
    )
  );

CREATE OR REPLACE FUNCTION public.tg_log_contact_request_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT;
  v_changes JSONB := '{}'::jsonb;
  v_action TEXT;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    v_changes := v_changes || jsonb_build_object('status', jsonb_build_object('from', OLD.status, 'to', NEW.status));
  END IF;
  IF NEW.internal_notes IS DISTINCT FROM OLD.internal_notes THEN
    v_changes := v_changes || jsonb_build_object('internal_notes', jsonb_build_object('changed', true));
  END IF;
  IF v_changes = '{}'::jsonb THEN
    RETURN NEW;
  END IF;

  IF v_changes ? 'status' THEN
    v_action := 'status_changed';
  ELSE
    v_action := 'notes_updated';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_action_log (area, record_id, record_label, action, details, actor_user_id, actor_email)
  VALUES ('enquiry', NEW.id, COALESCE(NEW.organization, NEW.name, NEW.email), v_action, v_changes, auth.uid(), v_email);

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_log_contact_request_change() FROM anon, authenticated, PUBLIC;

CREATE TRIGGER tg_contact_request_action_log
  AFTER UPDATE ON public.contact_requests
  FOR EACH ROW EXECUTE FUNCTION public.tg_log_contact_request_change();

CREATE OR REPLACE FUNCTION public.tg_log_payment_request_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();

  INSERT INTO public.admin_action_log (area, record_id, record_label, action, details, actor_user_id, actor_email)
  VALUES (
    'payment_request',
    NEW.id,
    NEW.reference,
    'status_changed',
    jsonb_build_object(
      'status', jsonb_build_object('from', OLD.status, 'to', NEW.status),
      'amount', NEW.total,
      'title', NEW.title,
      'decision_notes', NEW.decision_notes
    ),
    auth.uid(),
    v_email
  );

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tg_log_payment_request_change() FROM anon, authenticated, PUBLIC;

CREATE TRIGGER tg_payment_request_action_log
  AFTER UPDATE ON public.payment_requests
  FOR EACH ROW EXECUTE FUNCTION public.tg_log_payment_request_change();