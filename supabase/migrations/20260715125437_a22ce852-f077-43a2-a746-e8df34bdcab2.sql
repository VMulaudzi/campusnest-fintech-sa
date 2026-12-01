
CREATE TABLE public.verification_acknowledgements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  verification_id uuid NOT NULL REFERENCES public.asset_verifications(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  acknowledged_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (verification_id, student_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.verification_acknowledgements TO authenticated;
GRANT ALL ON public.verification_acknowledgements TO service_role;

ALTER TABLE public.verification_acknowledgements ENABLE ROW LEVEL SECURITY;

-- Admins: full access
CREATE POLICY "admin acknowledgements" ON public.verification_acknowledgements
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

-- Students: read their own
CREATE POLICY "student reads own acknowledgements" ON public.verification_acknowledgements
  FOR SELECT TO authenticated
  USING (public.is_student_owner(student_id));

-- Students: insert their own, only for verifications tied to their allocations
CREATE POLICY "student creates own acknowledgement" ON public.verification_acknowledgements
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_student_owner(student_id)
    AND student_id = public.current_student_id()
    AND EXISTS (
      SELECT 1 FROM public.asset_verifications v
      JOIN public.allocations a ON a.id = v.allocation_id
      WHERE v.id = verification_id AND a.student_id = student_id
    )
  );
