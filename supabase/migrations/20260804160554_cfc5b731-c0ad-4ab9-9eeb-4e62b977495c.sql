CREATE TABLE public.security_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  category text NOT NULL,
  action text NOT NULL,
  outcome text NOT NULL DEFAULT 'success',
  actor_id uuid,
  actor_email text,
  subject text,
  ip text,
  user_agent text,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX security_audit_log_occurred_idx ON public.security_audit_log (occurred_at DESC);
CREATE INDEX security_audit_log_category_idx ON public.security_audit_log (category, occurred_at DESC);

GRANT SELECT ON public.security_audit_log TO authenticated;
GRANT ALL ON public.security_audit_log TO service_role;

ALTER TABLE public.security_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins read security audit log"
  ON public.security_audit_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

-- Internal writer used by triggers and security-definer functions.
CREATE OR REPLACE FUNCTION public.log_security_event(
  _category text,
  _action text,
  _outcome text DEFAULT 'success',
  _actor_id uuid DEFAULT NULL,
  _actor_email text DEFAULT NULL,
  _subject text DEFAULT NULL,
  _detail jsonb DEFAULT '{}'::jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.security_audit_log (category, action, outcome, actor_id, actor_email, subject, detail)
  VALUES (left(_category, 60), left(_action, 80), left(coalesce(_outcome, 'success'), 30),
          _actor_id, left(_actor_email, 200), left(_subject, 200), coalesce(_detail, '{}'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION public.log_security_event(text, text, text, uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_security_event(text, text, text, uuid, text, text, jsonb) TO service_role;

-- Sign-in auditing: every recorded attempt lands in the audit trail.
CREATE OR REPLACE FUNCTION public.tg_login_attempt_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.security_audit_log (category, action, outcome, actor_email, subject, user_agent, detail)
  VALUES ('auth', 'sign_in_attempt',
          CASE WHEN NEW.succeeded THEN 'success' ELSE 'failure' END,
          NEW.email, NEW.email, NEW.user_agent,
          jsonb_build_object('reason', NEW.reason));
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_login_attempt_audit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS login_attempt_audit ON public.login_attempts;
CREATE TRIGGER login_attempt_audit
AFTER INSERT ON public.login_attempts
FOR EACH ROW EXECUTE FUNCTION public.tg_login_attempt_audit();

-- Escrow lookup auditing: record allowed and denied resolutions.
CREATE OR REPLACE FUNCTION public.resolve_escrow_account(_accommodation_id uuid, _funder_id uuid)
RETURNS TABLE(id uuid, name text, status text, agent_user_id uuid)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  rec record;
  visible boolean;
  exists_any boolean;
BEGIN
  SELECT e.id, e.name, e.status, e.agent_user_id INTO rec
  FROM public.pay_escrow_accounts e
  WHERE (
      public.is_pay_operator()
      OR e.agent_user_id = auth.uid()
      OR e.created_by = auth.uid()
      OR (e.accommodation_id IS NOT NULL AND public.owns_accommodation(e.accommodation_id))
      OR (e.funder_id IS NOT NULL AND public.owns_funder(e.funder_id))
    )
    AND (
      (e.accommodation_id IS NOT NULL AND e.accommodation_id = _accommodation_id)
      OR (e.accommodation_id IS NULL AND e.funder_id IS NOT NULL AND e.funder_id = _funder_id)
      OR (e.accommodation_id IS NULL AND e.funder_id IS NULL)
    )
  ORDER BY
    CASE WHEN e.accommodation_id = _accommodation_id THEN 0
         WHEN e.funder_id = _funder_id THEN 1
         ELSE 2 END,
    CASE WHEN e.status = 'approved' THEN 0 ELSE 1 END,
    e.created_at DESC
  LIMIT 1;

  visible := rec.id IS NOT NULL;

  SELECT EXISTS (
    SELECT 1 FROM public.pay_escrow_accounts e
    WHERE (e.accommodation_id IS NOT NULL AND e.accommodation_id = _accommodation_id)
       OR (e.accommodation_id IS NULL AND e.funder_id IS NOT NULL AND e.funder_id = _funder_id)
       OR (e.accommodation_id IS NULL AND e.funder_id IS NULL)
  ) INTO exists_any;

  INSERT INTO public.security_audit_log (category, action, outcome, actor_id, subject, detail)
  VALUES ('escrow', 'resolve_escrow_account',
          CASE WHEN visible THEN 'allowed' WHEN exists_any THEN 'denied' ELSE 'not_found' END,
          auth.uid(),
          coalesce(_accommodation_id::text, _funder_id::text),
          jsonb_build_object(
            'accommodation_id', _accommodation_id,
            'funder_id', _funder_id,
            'escrow_account_id', rec.id));

  IF visible THEN
    id := rec.id; name := rec.name; status := rec.status; agent_user_id := rec.agent_user_id;
    RETURN NEXT;
  END IF;
  RETURN;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_escrow_account(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_escrow_account(uuid, uuid) TO authenticated, service_role;