CREATE TABLE public.university_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  basis_key text NOT NULL DEFAULT 'placement_once',
  basis_cents integer NOT NULL DEFAULT 0,
  share_percent numeric(5,2) NOT NULL DEFAULT 0,
  amount_cents integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'earned',
  notes text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT university_credits_status_check CHECK (status = ANY (ARRAY['earned','invoiced','paid','void'])),
  CONSTRAINT university_credits_application_key UNIQUE (application_id)
);

CREATE INDEX idx_university_credits_university ON public.university_credits(university_id, created_at DESC);
CREATE INDEX idx_university_credits_status ON public.university_credits(status);

GRANT SELECT, UPDATE ON public.university_credits TO authenticated;
GRANT ALL ON public.university_credits TO service_role;

ALTER TABLE public.university_credits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin and finance read university credits"
  ON public.university_credits FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'finance_officer'::app_role)
    OR public.has_role(auth.uid(), 'manager'::app_role)
  );

CREATE POLICY "institution staff read own credits"
  ON public.university_credits FOR SELECT TO authenticated
  USING (public.can_manage_university(university_id));

CREATE POLICY "super admin updates university credits"
  ON public.university_credits FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE TRIGGER trg_university_credits_touch
  BEFORE UPDATE ON public.university_credits
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.book_university_credit(_application_id uuid, _university_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _share numeric(5,2);
  _basis integer;
  _student uuid;
BEGIN
  SELECT credit_share_percent INTO _share FROM public.universities WHERE id = _university_id;
  IF COALESCE(_share, 0) <= 0 THEN
    RETURN;
  END IF;

  _basis := COALESCE(public.pricing_amount('placement_once'), 0);
  IF _basis <= 0 THEN
    RETURN;
  END IF;

  SELECT student_id INTO _student FROM public.applications WHERE id = _application_id;

  INSERT INTO public.university_credits (
    university_id, application_id, student_id, basis_key, basis_cents, share_percent, amount_cents
  )
  VALUES (
    _university_id, _application_id, _student, 'placement_once', _basis, _share,
    round(_basis * _share / 100.0)::int
  )
  ON CONFLICT (application_id) DO NOTHING;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.book_university_credit(uuid, uuid) FROM anon, authenticated, PUBLIC;

CREATE OR REPLACE FUNCTION public.university_decide_application(
  _application_id uuid,
  _status text,
  _notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uni uuid;
  _old text;
  _label text;
  _email text;
BEGIN
  IF _status NOT IN ('under_review','waitlisted','approved','rejected') THEN
    RAISE EXCEPTION 'Invalid decision';
  END IF;

  SELECT cc.university_id, a.status::text,
         coalesce(a.applicant_full_name, trim(coalesce(s.first_name,'') || ' ' || coalesce(s.last_name,'')))
    INTO _uni, _old, _label
  FROM public.applications a
  LEFT JOIN public.students s ON s.id = a.student_id
  LEFT JOIN public.accommodations acc ON acc.id = a.accommodation_id
  LEFT JOIN public.accommodations pacc ON pacc.id = a.preferred_accommodation_id
  LEFT JOIN public.campuses cc
    ON cc.id = COALESCE(s.campus_id, acc.campus_id, pacc.campus_id, a.preferred_campus_id)
  WHERE a.id = _application_id;

  IF _uni IS NULL OR NOT public.can_manage_university(_uni) THEN
    RAISE EXCEPTION 'Not allowed to decide this application';
  END IF;

  UPDATE public.applications
     SET status = _status::application_status,
         reviewed_at = now(),
         reviewed_by = auth.uid(),
         screening_notes = COALESCE(nullif(trim(coalesce(_notes,'')), ''), screening_notes),
         under_review_at = CASE WHEN _status = 'under_review' THEN now() ELSE under_review_at END,
         waitlisted_at = CASE WHEN _status = 'waitlisted' THEN now() ELSE waitlisted_at END,
         approved_at = CASE WHEN _status = 'approved' THEN now() ELSE approved_at END,
         rejected_at = CASE WHEN _status = 'rejected' THEN now() ELSE rejected_at END,
         updated_at = now()
   WHERE id = _application_id;

  IF _status = 'approved' THEN
    PERFORM public.book_university_credit(_application_id, _uni);
  END IF;

  SELECT u.email INTO _email FROM auth.users u WHERE u.id = auth.uid();

  INSERT INTO public.admin_action_log (area, record_id, record_label, action, details, actor_user_id, actor_email)
  VALUES ('application', _application_id, COALESCE(_label, 'Application'), 'status_changed',
          jsonb_build_object('status', jsonb_build_object('from', _old, 'to', _status),
                             'notes', nullif(trim(coalesce(_notes,'')), '')),
          auth.uid(), _email);
END;
$$;

CREATE OR REPLACE FUNCTION public.university_credit_summary()
RETURNS TABLE (
  university_id uuid,
  university_name text,
  share_percent numeric,
  credits integer,
  earned_cents bigint,
  outstanding_cents bigint,
  paid_cents bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.id,
         u.name,
         u.credit_share_percent,
         count(c.id)::int,
         COALESCE(sum(c.amount_cents) FILTER (WHERE c.status <> 'void'), 0)::bigint,
         COALESCE(sum(c.amount_cents) FILTER (WHERE c.status IN ('earned','invoiced')), 0)::bigint,
         COALESCE(sum(c.amount_cents) FILTER (WHERE c.status = 'paid'), 0)::bigint
  FROM public.universities u
  JOIN public.university_credits c ON c.university_id = u.id
  WHERE public.has_role(auth.uid(), 'super_admin'::app_role)
     OR public.has_role(auth.uid(), 'finance_officer'::app_role)
     OR public.has_role(auth.uid(), 'manager'::app_role)
     OR public.can_manage_university(u.id)
  GROUP BY u.id, u.name, u.credit_share_percent
  ORDER BY 5 DESC;
$$;

REVOKE EXECUTE ON FUNCTION public.university_credit_summary() FROM anon;
GRANT EXECUTE ON FUNCTION public.university_credit_summary() TO authenticated;