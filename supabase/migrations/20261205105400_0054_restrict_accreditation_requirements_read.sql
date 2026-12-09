DROP POLICY IF EXISTS "Signed-in users read accreditation requirements" ON public.accreditation_requirements;

CREATE POLICY "Accreditation teams and residence owners read requirements"
ON public.accreditation_requirements FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR public.has_role(auth.uid(), 'grow_link_admin'::public.app_role)
  OR (university_id IS NULL AND (
        public.has_role(auth.uid(), 'university_staff'::public.app_role)
     OR public.has_role(auth.uid(), 'university_approver'::public.app_role)
     OR public.has_role(auth.uid(), 'campus_admin'::public.app_role)
     OR public.has_role(auth.uid(), 'manager'::public.app_role)
     OR public.has_role(auth.uid(), 'accommodation_provider'::public.app_role)))
  OR (university_id IS NOT NULL AND public.can_manage_university(university_id))
  OR EXISTS (SELECT 1 FROM public.accreditation_checklist_items i WHERE i.requirement_id = accreditation_requirements.id)
);