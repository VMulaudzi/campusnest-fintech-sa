CREATE TYPE public.partner_kind AS ENUM ('accommodation_provider','funder');
CREATE TYPE public.partner_verification_status AS ENUM ('pending','under_review','more_info','approved','rejected');

CREATE TABLE public.partner_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  partner_kind public.partner_kind NOT NULL,
  organization_name text NOT NULL,
  registration_number text,
  tax_number text,
  years_operating integer,
  website text,
  contact_person text,
  contact_email text,
  contact_phone text,
  physical_address text,
  province text,
  properties_count integer,
  total_rooms integer,
  fund_size numeric,
  focus_areas text,
  declaration_accepted boolean NOT NULL DEFAULT false,
  status public.partner_verification_status NOT NULL DEFAULT 'pending',
  reviewer_notes text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, partner_kind)
);

GRANT SELECT, INSERT, UPDATE ON public.partner_verifications TO authenticated;
GRANT ALL ON public.partner_verifications TO service_role;

ALTER TABLE public.partner_verifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "partner reads own verification"
ON public.partner_verifications FOR SELECT TO authenticated
USING (user_id = auth.uid());

CREATE POLICY "partner submits own verification"
ON public.partner_verifications FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid() AND status = 'pending');

CREATE POLICY "partner edits own pending verification"
ON public.partner_verifications FOR UPDATE TO authenticated
USING (user_id = auth.uid() AND status IN ('pending','more_info'))
WITH CHECK (user_id = auth.uid() AND status IN ('pending','more_info'));

CREATE POLICY "reviewers read all verifications"
ON public.partner_verifications FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(),'super_admin')
  OR public.has_role(auth.uid(),'campus_admin')
  OR public.has_role(auth.uid(),'manager')
);

CREATE POLICY "reviewers decide verifications"
ON public.partner_verifications FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(),'super_admin')
  OR public.has_role(auth.uid(),'campus_admin')
  OR public.has_role(auth.uid(),'manager')
)
WITH CHECK (
  public.has_role(auth.uid(),'super_admin')
  OR public.has_role(auth.uid(),'campus_admin')
  OR public.has_role(auth.uid(),'manager')
);

CREATE TRIGGER partner_verifications_set_updated_at
BEFORE UPDATE ON public.partner_verifications
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- True when the signed-in user is an approved partner (or holds no partner role at all).
CREATE OR REPLACE FUNCTION public.partner_is_verified(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = _user_id
      AND ur.role IN ('accommodation_provider','funder')
      AND NOT EXISTS (
        SELECT 1 FROM public.partner_verifications pv
        WHERE pv.user_id = _user_id
          AND pv.partner_kind = (CASE WHEN ur.role = 'funder' THEN 'funder' ELSE 'accommodation_provider' END)::public.partner_kind
          AND pv.status = 'approved'
      )
  )
  AND NOT public.has_role(_user_id, 'super_admin') IS NULL;
$$;

REVOKE EXECUTE ON FUNCTION public.partner_is_verified(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.partner_is_verified(uuid) TO authenticated, service_role;

-- Notify reviewers on submit, and the partner on decision.
CREATE OR REPLACE FUNCTION public.tg_partner_verification_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  reviewers uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(user_id) INTO reviewers
    FROM public.user_roles WHERE role IN ('super_admin','campus_admin','manager');
    IF reviewers IS NOT NULL THEN
      PERFORM public._notify_users(
        reviewers, 'partners', 'partner_verification_submitted',
        'New partner verification request',
        NEW.organization_name || ' requested verification as a ' ||
          CASE WHEN NEW.partner_kind = 'funder' THEN 'bursary funder' ELSE 'accommodation provider' END || '.',
        '/admin/partner-verifications', jsonb_build_object('verification_id', NEW.id)
      );
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public._notify_users(
      ARRAY[NEW.user_id], 'partners', 'partner_verification_' || NEW.status::text,
      'Verification ' || replace(NEW.status::text, '_', ' '),
      COALESCE(NEW.reviewer_notes, 'Your Grow-Link partner verification status changed to ' || replace(NEW.status::text,'_',' ') || '.'),
      '/verification', jsonb_build_object('verification_id', NEW.id)
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER partner_verifications_notify
AFTER INSERT OR UPDATE ON public.partner_verifications
FOR EACH ROW EXECUTE FUNCTION public.tg_partner_verification_notify();

-- Stamp reviewer identity on decisions.
CREATE OR REPLACE FUNCTION public.tg_partner_verification_stamp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NEW.status IN ('approved','rejected','more_info','under_review') THEN
    NEW.reviewed_by := auth.uid();
    NEW.reviewed_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER partner_verifications_stamp
BEFORE UPDATE ON public.partner_verifications
FOR EACH ROW EXECUTE FUNCTION public.tg_partner_verification_stamp();