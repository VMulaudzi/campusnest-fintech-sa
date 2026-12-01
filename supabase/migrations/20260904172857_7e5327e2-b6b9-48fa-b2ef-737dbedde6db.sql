CREATE TABLE public.whatsapp_credit_bundles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  label text NOT NULL,
  credits integer NOT NULL CHECK (credits > 0),
  base_cost_cents integer NOT NULL CHECK (base_cost_cents >= 0),
  markup_percent numeric(5,2) NOT NULL DEFAULT 3.00,
  currency text NOT NULL DEFAULT 'ZAR',
  paddle_price_id text,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.whatsapp_credit_bundles TO authenticated;
GRANT ALL ON public.whatsapp_credit_bundles TO service_role;
ALTER TABLE public.whatsapp_credit_bundles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anyone signed in reads bundles" ON public.whatsapp_credit_bundles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "super admin manages bundles" ON public.whatsapp_credit_bundles
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE TABLE public.whatsapp_credit_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL UNIQUE,
  balance integer NOT NULL DEFAULT 0 CHECK (balance >= 0),
  lifetime_purchased integer NOT NULL DEFAULT 0,
  lifetime_used integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.whatsapp_credit_wallets TO authenticated;
GRANT ALL ON public.whatsapp_credit_wallets TO service_role;
ALTER TABLE public.whatsapp_credit_wallets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads wallet" ON public.whatsapp_credit_wallets
  FOR SELECT TO authenticated
  USING (owner_user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'));

CREATE TABLE public.whatsapp_credit_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  bundle_key text,
  credits integer NOT NULL DEFAULT 0,
  amount_cents integer,
  currency text DEFAULT 'ZAR',
  paddle_transaction_id text UNIQUE,
  status text NOT NULL DEFAULT 'completed',
  environment text NOT NULL DEFAULT 'sandbox',
  source text NOT NULL DEFAULT 'checkout',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_wa_purchases_user ON public.whatsapp_credit_purchases(user_id, created_at DESC);
GRANT SELECT ON public.whatsapp_credit_purchases TO authenticated;
GRANT ALL ON public.whatsapp_credit_purchases TO service_role;
ALTER TABLE public.whatsapp_credit_purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads purchases" ON public.whatsapp_credit_purchases
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'));

CREATE TABLE public.whatsapp_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  phone text NOT NULL,
  display_name text,
  last_message_at timestamptz,
  last_message_preview text,
  last_direction text,
  unread_count integer NOT NULL DEFAULT 0,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, phone)
);
CREATE INDEX idx_wa_threads_owner ON public.whatsapp_threads(owner_user_id, last_message_at DESC);
CREATE INDEX idx_wa_threads_phone ON public.whatsapp_threads(phone);
GRANT SELECT, INSERT, UPDATE ON public.whatsapp_threads TO authenticated;
GRANT ALL ON public.whatsapp_threads TO service_role;
ALTER TABLE public.whatsapp_threads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads threads" ON public.whatsapp_threads
  FOR SELECT TO authenticated
  USING (owner_user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'));
CREATE POLICY "owner creates threads" ON public.whatsapp_threads
  FOR INSERT TO authenticated WITH CHECK (owner_user_id = auth.uid());
CREATE POLICY "owner updates threads" ON public.whatsapp_threads
  FOR UPDATE TO authenticated
  USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());

CREATE TABLE public.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.whatsapp_threads(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('inbound','outbound')),
  body text NOT NULL,
  media_url text,
  status text NOT NULL DEFAULT 'sent',
  error text,
  provider_ref text,
  credits_used integer NOT NULL DEFAULT 0,
  sender_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_wa_messages_thread ON public.whatsapp_messages(thread_id, created_at);
CREATE INDEX idx_wa_messages_ref ON public.whatsapp_messages(provider_ref);
GRANT SELECT ON public.whatsapp_messages TO authenticated;
GRANT ALL ON public.whatsapp_messages TO service_role;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads messages" ON public.whatsapp_messages
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.whatsapp_threads t
    WHERE t.id = whatsapp_messages.thread_id
      AND (t.owner_user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'))
  ));

CREATE OR REPLACE FUNCTION public.whatsapp_balance(_user uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT balance FROM public.whatsapp_credit_wallets WHERE owner_user_id = _user), 0);
$$;
GRANT EXECUTE ON FUNCTION public.whatsapp_balance(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.consume_whatsapp_credits(_user uuid, _amount integer DEFAULT 1)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE remaining integer;
BEGIN
  UPDATE public.whatsapp_credit_wallets
     SET balance = balance - _amount,
         lifetime_used = lifetime_used + _amount,
         updated_at = now()
   WHERE owner_user_id = _user AND balance >= _amount
   RETURNING balance INTO remaining;
  IF remaining IS NULL THEN
    RAISE EXCEPTION 'insufficient_whatsapp_credits';
  END IF;
  RETURN remaining;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.consume_whatsapp_credits(uuid, integer) FROM anon, authenticated, PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_whatsapp_credits(uuid, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.add_whatsapp_credits(_user uuid, _amount integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE remaining integer;
BEGIN
  INSERT INTO public.whatsapp_credit_wallets (owner_user_id, balance, lifetime_purchased)
  VALUES (_user, _amount, _amount)
  ON CONFLICT (owner_user_id) DO UPDATE
    SET balance = public.whatsapp_credit_wallets.balance + EXCLUDED.balance,
        lifetime_purchased = public.whatsapp_credit_wallets.lifetime_purchased + EXCLUDED.balance,
        updated_at = now()
  RETURNING balance INTO remaining;
  RETURN remaining;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.add_whatsapp_credits(uuid, integer) FROM anon, authenticated, PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_whatsapp_credits(uuid, integer) TO service_role;

CREATE TRIGGER trg_wa_threads_updated BEFORE UPDATE ON public.whatsapp_threads
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_wa_wallets_updated BEFORE UPDATE ON public.whatsapp_credit_wallets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_wa_bundles_updated BEFORE UPDATE ON public.whatsapp_credit_bundles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.whatsapp_credit_bundles (key, label, credits, base_cost_cents, currency, paddle_price_id, sort_order)
VALUES
  ('whatsapp_credits_100', 'Starter — 100 messages', 100, 4000, 'ZAR', 'whatsapp_credits_100', 1),
  ('whatsapp_credits_500', 'Standard — 500 messages', 500, 20000, 'ZAR', 'whatsapp_credits_500', 2),
  ('whatsapp_credits_2000', 'Bulk — 2 000 messages', 2000, 80000, 'ZAR', 'whatsapp_credits_2000', 3);