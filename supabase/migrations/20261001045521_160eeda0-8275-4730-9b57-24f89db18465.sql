CREATE TABLE public.contractor_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE REFERENCES public.maintenance_requests(id) ON DELETE CASCADE,
  provider_id uuid REFERENCES public.service_providers(id) ON DELETE CASCADE,
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  reviewer_id uuid DEFAULT auth.uid(),
  reviewer_label text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_contractor_reviews_provider ON public.contractor_reviews(provider_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contractor_reviews TO authenticated;
GRANT ALL ON public.contractor_reviews TO service_role;
ALTER TABLE public.contractor_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Landlords staff and reviewed contractor read reviews" ON public.contractor_reviews
FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(),'accommodation_provider') OR public.is_portfolio_admin()
  OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'manager')
  OR EXISTS (SELECT 1 FROM public.service_providers sp WHERE sp.id = provider_id AND sp.account_user_id = auth.uid())
);
CREATE POLICY "Job payer creates review" ON public.contractor_reviews
FOR INSERT TO authenticated WITH CHECK (public.is_job_payer(request_id));
CREATE POLICY "Reviewer edits own review" ON public.contractor_reviews
FOR UPDATE TO authenticated USING (reviewer_id = auth.uid()) WITH CHECK (reviewer_id = auth.uid());
CREATE POLICY "Reviewer deletes own review" ON public.contractor_reviews
FOR DELETE TO authenticated USING (reviewer_id = auth.uid());

CREATE OR REPLACE FUNCTION public.tg_contractor_review_before()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  SELECT status, assigned_provider_id INTO r FROM maintenance_requests WHERE id = NEW.request_id;
  IF r IS NULL THEN RAISE EXCEPTION 'Job not found'; END IF;
  IF r.status::text <> 'paid' THEN RAISE EXCEPTION 'You can rate the contractor once the job is paid'; END IF;
  IF r.assigned_provider_id IS NULL THEN RAISE EXCEPTION 'No contractor on this job'; END IF;
  NEW.provider_id := r.assigned_provider_id;
  NEW.request_id := COALESCE(OLD.request_id, NEW.request_id);
  IF TG_OP = 'INSERT' THEN NEW.reviewer_id := auth.uid(); END IF;
  NEW.comment := left(NULLIF(trim(NEW.comment),''), 1000);
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_contractor_review_before() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER contractor_review_before BEFORE INSERT OR UPDATE ON public.contractor_reviews
FOR EACH ROW EXECUTE FUNCTION public.tg_contractor_review_before();