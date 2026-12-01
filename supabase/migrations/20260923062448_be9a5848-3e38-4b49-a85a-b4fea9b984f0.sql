DROP POLICY IF EXISTS "everyone signed in reads the checklist" ON public.provider_document_requirements;

CREATE POLICY "providers and staff read the checklist"
ON public.provider_document_requirements
FOR SELECT
TO authenticated
USING (
  public.is_portfolio_admin()
  OR public.has_role(auth.uid(), 'accommodation_provider')
  OR EXISTS (
    SELECT 1 FROM public.service_providers sp
    WHERE sp.account_user_id = auth.uid() OR sp.owner_user_id = auth.uid()
  )
);

REVOKE SELECT ON public.provider_document_requirements FROM anon;