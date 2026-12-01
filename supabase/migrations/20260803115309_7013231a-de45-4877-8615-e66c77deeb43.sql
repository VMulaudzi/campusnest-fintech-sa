CREATE TABLE public.allocation_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  existing_allocation_id uuid REFERENCES public.allocations(id) ON DELETE SET NULL,
  existing_accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  requested_accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  requested_room_id uuid REFERENCES public.rooms(id) ON DELETE SET NULL,
  university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL,
  requires_university_approval boolean NOT NULL DEFAULT false,
  university_approved_by uuid,
  university_approved_at timestamptz,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  resolution text,
  resolution_notes text,
  raised_by uuid,
  raised_by_email text,
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT allocation_conflicts_status_chk CHECK (status IN ('open','approved','rejected','resolved'))
);

GRANT SELECT, INSERT, UPDATE ON public.allocation_conflicts TO authenticated;
GRANT ALL ON public.allocation_conflicts TO service_role;

ALTER TABLE public.allocation_conflicts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Portfolio admins manage conflicts"
ON public.allocation_conflicts FOR ALL TO authenticated
USING (public.is_portfolio_admin())
WITH CHECK (public.is_portfolio_admin());

CREATE POLICY "Providers view conflicts for their residences"
ON public.allocation_conflicts FOR SELECT TO authenticated
USING (
  public.owns_accommodation(existing_accommodation_id)
  OR public.owns_accommodation(requested_accommodation_id)
);

CREATE POLICY "Providers raise conflicts for their residences"
ON public.allocation_conflicts FOR INSERT TO authenticated
WITH CHECK (
  public.owns_accommodation(requested_accommodation_id)
  OR public.owns_accommodation(existing_accommodation_id)
);

CREATE POLICY "University staff view own institution conflicts"
ON public.allocation_conflicts FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'university_staff'::app_role)
  AND university_id IS NOT NULL
  AND university_id = public.staff_university_id()
);

CREATE POLICY "University staff approve own institution conflicts"
ON public.allocation_conflicts FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'university_staff'::app_role)
  AND university_id IS NOT NULL
  AND university_id = public.staff_university_id()
)
WITH CHECK (
  public.has_role(auth.uid(), 'university_staff'::app_role)
  AND university_id IS NOT NULL
  AND university_id = public.staff_university_id()
);

CREATE TRIGGER allocation_conflicts_set_updated_at
BEFORE UPDATE ON public.allocation_conflicts
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX allocation_conflicts_student_idx ON public.allocation_conflicts (student_id);
CREATE INDEX allocation_conflicts_status_idx ON public.allocation_conflicts (status);