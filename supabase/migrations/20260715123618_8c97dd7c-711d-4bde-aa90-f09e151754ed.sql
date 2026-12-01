
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TABLE public.room_asset_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE CASCADE,
  item_name text NOT NULL,
  required boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.room_asset_templates TO authenticated;
GRANT ALL ON public.room_asset_templates TO service_role;

ALTER TABLE public.room_asset_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage room asset templates"
ON public.room_asset_templates FOR ALL TO authenticated
USING (has_role(auth.uid(), 'super_admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Authenticated can read room asset templates"
ON public.room_asset_templates FOR SELECT TO authenticated
USING (true);

CREATE INDEX idx_room_asset_templates_accommodation ON public.room_asset_templates(accommodation_id);
CREATE UNIQUE INDEX uniq_room_asset_templates_default_item
  ON public.room_asset_templates(item_name) WHERE is_default = true;

CREATE TRIGGER trg_room_asset_templates_updated_at
BEFORE UPDATE ON public.room_asset_templates
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.room_asset_templates (accommodation_id, item_name, required, sort_order, is_default) VALUES
  (NULL, 'Curtains / Blinds',           true, 10, true),
  (NULL, 'Lockable Room',               true, 20, true),
  (NULL, 'Bed and Mattress (Unsoiled)', true, 30, true),
  (NULL, 'Study Table',                 true, 40, true),
  (NULL, 'Chair',                       true, 50, true),
  (NULL, 'Bookshelf',                   true, 60, true),
  (NULL, 'Paper Bin',                   true, 70, true),
  (NULL, 'Study Lamp',                  true, 80, true),
  (NULL, 'Ceiling Lamp',                true, 90, true);
