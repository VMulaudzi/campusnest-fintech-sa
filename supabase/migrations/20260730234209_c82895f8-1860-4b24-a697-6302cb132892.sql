DROP POLICY IF EXISTS invoice_lines_select ON public.invoice_lines;
CREATE POLICY invoice_lines_select ON public.invoice_lines
FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.invoices i
  WHERE i.id = invoice_lines.invoice_id
    AND (
      public.is_student_owner(i.student_id)
      OR public.has_role(auth.uid(), 'super_admin'::app_role)
      OR public.has_role(auth.uid(), 'campus_admin'::app_role)
      OR public.has_role(auth.uid(), 'manager'::app_role)
      OR public.has_role(auth.uid(), 'university_staff'::app_role)
      OR public.has_role(auth.uid(), 'finance_officer'::app_role)
      OR public.has_role(auth.uid(), 'accommodation_provider'::app_role)
    )
));