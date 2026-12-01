CREATE TYPE public.enquiry_status AS ENUM ('new','in_progress','awaiting_reply','won','closed');

ALTER TABLE public.contact_requests
  ADD COLUMN status public.enquiry_status NOT NULL DEFAULT 'new',
  ADD COLUMN internal_notes TEXT,
  ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX idx_contact_requests_status ON public.contact_requests (status, created_at DESC);

CREATE OR REPLACE FUNCTION public.tg_contact_request_touch()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

CREATE TRIGGER contact_requests_touch
  BEFORE UPDATE ON public.contact_requests
  FOR EACH ROW EXECUTE FUNCTION public.tg_contact_request_touch();

DROP POLICY IF EXISTS "admin manages contact" ON public.contact_requests;
CREATE POLICY "admin manages contact" ON public.contact_requests
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));