-- Universities reference table
CREATE TABLE public.universities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  short_code text UNIQUE,
  province text,
  institution_type text NOT NULL DEFAULT 'university',
  website text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.universities TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.universities TO authenticated;
GRANT ALL ON public.universities TO service_role;

ALTER TABLE public.universities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Universities readable by all"
  ON public.universities FOR SELECT
  USING (true);

CREATE POLICY "Super admins manage universities"
  ON public.universities FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE TRIGGER universities_set_updated_at
  BEFORE UPDATE ON public.universities
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Link campuses to a university
ALTER TABLE public.campuses
  ADD COLUMN university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL;

CREATE INDEX campuses_university_id_idx ON public.campuses(university_id);

-- Seed the 26 SA public universities
INSERT INTO public.universities (name, short_code, province, institution_type) VALUES
  ('University of Cape Town', 'UCT', 'Western Cape', 'university'),
  ('Stellenbosch University', 'SU', 'Western Cape', 'university'),
  ('University of the Western Cape', 'UWC', 'Western Cape', 'university'),
  ('Cape Peninsula University of Technology', 'CPUT', 'Western Cape', 'university_of_technology'),
  ('University of the Witwatersrand', 'Wits', 'Gauteng', 'university'),
  ('University of Johannesburg', 'UJ', 'Gauteng', 'university'),
  ('University of Pretoria', 'UP', 'Gauteng', 'university'),
  ('University of South Africa', 'UNISA', 'Gauteng', 'university'),
  ('Tshwane University of Technology', 'TUT', 'Gauteng', 'university_of_technology'),
  ('Vaal University of Technology', 'VUT', 'Gauteng', 'university_of_technology'),
  ('Sefako Makgatho Health Sciences University', 'SMU', 'Gauteng', 'university'),
  ('University of KwaZulu-Natal', 'UKZN', 'KwaZulu-Natal', 'university'),
  ('Durban University of Technology', 'DUT', 'KwaZulu-Natal', 'university_of_technology'),
  ('Mangosuthu University of Technology', 'MUT', 'KwaZulu-Natal', 'university_of_technology'),
  ('University of Zululand', 'UNIZULU', 'KwaZulu-Natal', 'university'),
  ('Rhodes University', 'RU', 'Eastern Cape', 'university'),
  ('Nelson Mandela University', 'NMU', 'Eastern Cape', 'university'),
  ('Walter Sisulu University', 'WSU', 'Eastern Cape', 'university'),
  ('University of Fort Hare', 'UFH', 'Eastern Cape', 'university'),
  ('University of the Free State', 'UFS', 'Free State', 'university'),
  ('Central University of Technology', 'CUT', 'Free State', 'university_of_technology'),
  ('North-West University', 'NWU', 'North West', 'university'),
  ('University of Limpopo', 'UL', 'Limpopo', 'university'),
  ('University of Venda', 'UNIVEN', 'Limpopo', 'university'),
  ('University of Mpumalanga', 'UMP', 'Mpumalanga', 'university'),
  ('Sol Plaatje University', 'SPU', 'Northern Cape', 'university');
