CREATE TABLE public.user_consents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    consent_type text NOT NULL,
    version text NOT NULL,
    consented_at timestamp with time zone NOT NULL DEFAULT now(),
    ip_address text,
    user_agent text,
    created_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.user_consents TO authenticated;
GRANT ALL ON public.user_consents TO service_role;

ALTER TABLE public.user_consents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can insert their own consent"
ON public.user_consents
FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can read their own consent"
ON public.user_consents
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

COMMENT ON TABLE public.user_consents IS 'Records of user consent, including third-party data sharing for matching and decision-making.';