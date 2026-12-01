CREATE TABLE public.bulk_account_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('student','provider')),
  actor_user_id uuid,
  actor_email text,
  reset_existing boolean NOT NULL DEFAULT false,
  send_welcome_email boolean NOT NULL DEFAULT false,
  scope text NOT NULL DEFAULT 'all',
  total integer NOT NULL DEFAULT 0,
  created_count integer NOT NULL DEFAULT 0,
  linked_count integer NOT NULL DEFAULT 0,
  reset_count integer NOT NULL DEFAULT 0,
  skipped_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  emailed_count integer NOT NULL DEFAULT 0,
  rows jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.bulk_account_runs TO authenticated;
GRANT ALL ON public.bulk_account_runs TO service_role;

ALTER TABLE public.bulk_account_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bulk_account_runs_admin_read" ON public.bulk_account_runs
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'));

CREATE INDEX bulk_account_runs_created_at_idx ON public.bulk_account_runs (created_at DESC);