CREATE TABLE public.whatsapp_concierge_sessions (
  phone text PRIMARY KEY,
  student_id uuid,
  verified_until timestamptz,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  state text NOT NULL DEFAULT 'idle',
  draft jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.whatsapp_concierge_sessions TO service_role;
ALTER TABLE public.whatsapp_concierge_sessions ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.whatsapp_concierge_sessions IS 'Server-only WhatsApp concierge state; no client policies by design.';