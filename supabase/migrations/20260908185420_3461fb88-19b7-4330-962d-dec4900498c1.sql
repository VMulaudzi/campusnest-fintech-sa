CREATE TABLE public.pay_payout_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id uuid NOT NULL REFERENCES public.pay_student_payouts(id) ON DELETE CASCADE,
  action text NOT NULL,
  actor_id uuid,
  actor_email text,
  detail text,
  amount numeric,
  reference text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX pay_payout_events_payout_idx ON public.pay_payout_events(payout_id, created_at DESC);

GRANT SELECT ON public.pay_payout_events TO authenticated;
GRANT ALL ON public.pay_payout_events TO service_role;

ALTER TABLE public.pay_payout_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Payments office can read payout events"
ON public.pay_payout_events FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin')
  OR public.has_role(auth.uid(), 'grow_link_admin')
  OR public.has_role(auth.uid(), 'finance_officer')
  OR public.has_role(auth.uid(), 'manager')
);

CREATE POLICY "Students can read their own payout events"
ON public.pay_payout_events FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.pay_student_payouts p
    JOIN public.students s ON s.id = p.student_id
    WHERE p.id = pay_payout_events.payout_id AND s.user_id = auth.uid()
  )
);