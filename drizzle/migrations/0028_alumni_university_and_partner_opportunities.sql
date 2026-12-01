-- Universities post their own opportunities; partner logins submit opportunities for university approval.
ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS university_id uuid REFERENCES public.universities(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS review_status text,
  ADD COLUMN IF NOT EXISTS review_note text,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

ALTER TABLE public.opportunities
  ADD CONSTRAINT opportunities_review_status_check
  CHECK (review_status IS NULL OR review_status IN ('pending', 'approved', 'rejected'));

CREATE INDEX IF NOT EXISTS opportunities_university_id_idx ON public.opportunities(university_id);
CREATE INDEX IF NOT EXISTS opportunities_partner_review_idx ON public.opportunities(alumni_partner_id, review_status);

CREATE TABLE public.alumni_partner_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.alumni_partners(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  email text NOT NULL,
  full_name text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id, user_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.alumni_partner_members TO authenticated;
GRANT ALL ON public.alumni_partner_members TO service_role;
ALTER TABLE public.alumni_partner_members ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_alumni_partner_member(_partner_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT _partner_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.alumni_partner_members m
    JOIN public.alumni_partners p ON p.id = m.partner_id
    WHERE m.partner_id = _partner_id AND m.user_id = auth.uid() AND p.is_active
  );
$$;
REVOKE EXECUTE ON FUNCTION public.is_alumni_partner_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_alumni_partner_member(uuid) TO authenticated, service_role;

CREATE POLICY "alumni office manages partner logins" ON public.alumni_partner_members
  FOR ALL TO authenticated
  USING (public.can_manage_alumni(public.alumni_partner_university(partner_id)))
  WITH CHECK (public.can_manage_alumni(public.alumni_partner_university(partner_id)));

CREATE POLICY "partner users read own membership" ON public.alumni_partner_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "partner users read own partner" ON public.alumni_partners
  FOR SELECT TO authenticated
  USING (public.is_alumni_partner_member(id));

-- Office: partner opportunities (office-posted or partner-submitted, reviewed by the office).
DROP POLICY IF EXISTS "alumni office manages partner opportunities" ON public.opportunities;
CREATE POLICY "alumni office manages partner opportunities" ON public.opportunities
  FOR ALL TO authenticated
  USING (alumni_partner_id IS NOT NULL AND public.can_manage_alumni(public.alumni_partner_university(alumni_partner_id)))
  WITH CHECK (
    alumni_partner_id IS NOT NULL
    AND source IN ('admin'::public.opportunity_source, 'employer'::public.opportunity_source)
    AND alumni_id IS NULL AND employer_id IS NULL AND university_id IS NULL
    AND public.can_manage_alumni(public.alumni_partner_university(alumni_partner_id))
  );

-- Office: the university's own opportunities.
CREATE POLICY "alumni office manages university opportunities" ON public.opportunities
  FOR ALL TO authenticated
  USING (university_id IS NOT NULL AND public.can_manage_alumni(university_id))
  WITH CHECK (
    university_id IS NOT NULL
    AND source = 'admin'::public.opportunity_source
    AND alumni_partner_id IS NULL AND alumni_id IS NULL AND employer_id IS NULL
    AND public.can_manage_alumni(university_id)
  );

-- Partner logins: submit, read, edit and withdraw their own organisation's posts; never publish.
CREATE POLICY "partner users read partner opportunities" ON public.opportunities
  FOR SELECT TO authenticated
  USING (alumni_partner_id IS NOT NULL AND public.is_alumni_partner_member(alumni_partner_id));

CREATE POLICY "partner users submit opportunities" ON public.opportunities
  FOR INSERT TO authenticated
  WITH CHECK (
    alumni_partner_id IS NOT NULL
    AND public.is_alumni_partner_member(alumni_partner_id)
    AND source = 'employer'::public.opportunity_source
    AND posted_by = auth.uid()
    AND is_active = false
    AND review_status = 'pending'
    AND alumni_id IS NULL AND employer_id IS NULL AND university_id IS NULL
  );

CREATE POLICY "partner users edit unapproved opportunities" ON public.opportunities
  FOR UPDATE TO authenticated
  USING (
    alumni_partner_id IS NOT NULL
    AND public.is_alumni_partner_member(alumni_partner_id)
    AND review_status IN ('pending', 'rejected')
  )
  WITH CHECK (
    alumni_partner_id IS NOT NULL
    AND public.is_alumni_partner_member(alumni_partner_id)
    AND source = 'employer'::public.opportunity_source
    AND is_active = false
    AND review_status = 'pending'
    AND alumni_id IS NULL AND employer_id IS NULL AND university_id IS NULL
  );

CREATE POLICY "partner users withdraw opportunities" ON public.opportunities
  FOR DELETE TO authenticated
  USING (
    alumni_partner_id IS NOT NULL
    AND public.is_alumni_partner_member(alumni_partner_id)
    AND source = 'employer'::public.opportunity_source
  );

-- Partner submissions can only go live once approved; review decisions are stamped.
CREATE OR REPLACE FUNCTION public.guard_partner_opportunity_review()
RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.review_status IN ('pending', 'rejected') THEN
    NEW.is_active := false;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.review_status IS DISTINCT FROM OLD.review_status THEN
      IF NEW.review_status IN ('approved', 'rejected') THEN
        NEW.reviewed_by := auth.uid();
        NEW.reviewed_at := now();
      ELSE
        NEW.reviewed_by := NULL;
        NEW.reviewed_at := NULL;
      END IF;
    ELSE
      NEW.reviewed_by := OLD.reviewed_by;
      NEW.reviewed_at := OLD.reviewed_at;
    END IF;
  ELSE
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_partner_opportunity_review
  BEFORE INSERT OR UPDATE ON public.opportunities
  FOR EACH ROW EXECUTE FUNCTION public.guard_partner_opportunity_review();