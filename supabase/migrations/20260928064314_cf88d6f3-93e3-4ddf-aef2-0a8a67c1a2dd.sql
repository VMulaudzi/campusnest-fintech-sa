ALTER TYPE public.maintenance_category ADD VALUE IF NOT EXISTS 'ict';
ALTER TABLE public.maintenance_requests
  ADD COLUMN IF NOT EXISTS ict_subcategory text,
  ADD COLUMN IF NOT EXISTS speed_test_id uuid REFERENCES public.internet_speed_tests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ap_photo_path text;
ALTER TABLE public.maintenance_requests
  ADD CONSTRAINT maintenance_requests_ict_sub_chk CHECK (ict_subcategory IS NULL OR ict_subcategory IN ('internet','cctv','access_control','electric_fence','dstv','other'));

CREATE OR REPLACE FUNCTION public.tg_mr_ict_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.ict_subcategory = 'internet' AND (NEW.speed_test_id IS NULL OR NEW.ap_photo_path IS NULL) THEN
    RAISE EXCEPTION 'Internet issues need a speed test and a photo of the affected access point';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_mr_ict_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER tg_mr_ict_guard BEFORE INSERT ON public.maintenance_requests FOR EACH ROW EXECUTE FUNCTION public.tg_mr_ict_guard();