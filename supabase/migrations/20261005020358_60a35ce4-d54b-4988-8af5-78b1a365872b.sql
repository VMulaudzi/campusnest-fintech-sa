DROP POLICY "maintenance operators manage requests" ON public.maintenance_requests;
CREATE POLICY "staff view maintenance in scope" ON public.maintenance_requests FOR SELECT TO authenticated
  USING (is_portfolio_admin() OR staff_sees_accommodation(accommodation_id));
CREATE POLICY "managers edit maintenance" ON public.maintenance_requests FOR UPDATE TO authenticated
  USING (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'manager'))
  WITH CHECK (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'manager'));
CREATE POLICY "managers delete maintenance" ON public.maintenance_requests FOR DELETE TO authenticated
  USING (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'manager'));
CREATE POLICY "managers create maintenance" ON public.maintenance_requests FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'manager'));

DROP POLICY "finance updates payment requests" ON public.payment_requests;
CREATE POLICY "finance updates payment requests" ON public.payment_requests FOR UPDATE TO authenticated
  USING (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'finance_officer') OR has_role(auth.uid(),'payment_approver'))
  WITH CHECK (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'finance_officer') OR has_role(auth.uid(),'payment_approver'));
DROP POLICY "finance deletes payment requests" ON public.payment_requests;
CREATE POLICY "finance deletes payment requests" ON public.payment_requests FOR DELETE TO authenticated
  USING (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'finance_officer'));
DROP POLICY "operators create payment requests" ON public.payment_requests;
CREATE POLICY "operators create payment requests" ON public.payment_requests FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND (has_role(auth.uid(),'super_admin') OR has_role(auth.uid(),'finance_officer')
    OR (accommodation_id IS NOT NULL AND owns_accommodation(accommodation_id))));