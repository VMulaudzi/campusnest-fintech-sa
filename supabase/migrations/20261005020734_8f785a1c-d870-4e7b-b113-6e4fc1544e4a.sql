DROP POLICY "invoices_staff_write" ON public.invoices;
CREATE POLICY "invoices_staff_read" ON public.invoices FOR SELECT TO authenticated
  USING (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'campus_admin') OR has_role(auth.uid(),'manager') OR has_role(auth.uid(),'finance_officer'));
CREATE POLICY "invoices_finance_write" ON public.invoices FOR ALL TO authenticated
  USING (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'finance_officer'))
  WITH CHECK (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'finance_officer'));