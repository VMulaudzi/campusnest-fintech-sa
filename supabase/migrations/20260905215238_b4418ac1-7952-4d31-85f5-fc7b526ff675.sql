
-- 1. Student notification when a room check (asset verification) is recorded
CREATE OR REPLACE FUNCTION public.tg_asset_verification_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _student_user uuid; _student uuid; _res text; _room text;
BEGIN
  SELECT al.student_id, a.name, r.room_number INTO _student, _res, _room
  FROM public.allocations al
  LEFT JOIN public.rooms r ON r.id = al.room_id
  LEFT JOIN public.accommodations a ON a.id = r.accommodation_id
  WHERE al.id = NEW.allocation_id;

  IF _student IS NULL THEN RETURN NEW; END IF;
  _student_user := public._student_user_id(_student);
  IF _student_user IS NULL THEN RETURN NEW; END IF;

  PERFORM public._notify_users(
    ARRAY[_student_user], 'verification',
    'my_verification_' || NEW.verification_type::text,
    CASE NEW.verification_type::text
      WHEN 'intake' THEN 'Your move-in room check is ready'
      ELSE 'Your move-out room check is ready'
    END,
    'A ' || NEW.verification_type::text || ' room check was recorded for ' ||
    COALESCE(_res, 'your residence') || COALESCE(', room ' || _room, '') ||
    '. Open your portal to review the item list and photos.',
    '/portal/reports',
    jsonb_build_object('verification_id', NEW.id, 'verification_type', NEW.verification_type));
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS tg_asset_verification_notify ON public.asset_verifications;
CREATE TRIGGER tg_asset_verification_notify
AFTER INSERT ON public.asset_verifications
FOR EACH ROW EXECUTE FUNCTION public.tg_asset_verification_notify();

-- 2. Multiple quotations per maintenance job
CREATE TABLE public.maintenance_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.maintenance_requests(id) ON DELETE CASCADE,
  provider_id uuid REFERENCES public.service_providers(id) ON DELETE SET NULL,
  provider_name text,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  lead_time_days integer CHECK (lead_time_days >= 0),
  valid_until date,
  notes text,
  file_path text,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','accepted','declined','withdrawn')),
  decision_reason text,
  decided_at timestamptz,
  decided_by uuid,
  submitted_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_quotes TO authenticated;
GRANT ALL ON public.maintenance_quotes TO service_role;
ALTER TABLE public.maintenance_quotes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read quotes for visible jobs" ON public.maintenance_quotes
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.maintenance_requests m WHERE m.id = request_id
          AND (public.is_portfolio_admin() OR public.is_maintenance_operator(auth.uid())
               OR public.owns_accommodation(m.accommodation_id)
               OR public.has_role(auth.uid(),'finance_officer')))
);

CREATE POLICY "manage quotes for own jobs" ON public.maintenance_quotes
FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM public.maintenance_requests m WHERE m.id = request_id
          AND (public.is_portfolio_admin() OR public.is_maintenance_operator(auth.uid())
               OR public.owns_accommodation(m.accommodation_id)))
) WITH CHECK (
  EXISTS (SELECT 1 FROM public.maintenance_requests m WHERE m.id = request_id
          AND (public.is_portfolio_admin() OR public.is_maintenance_operator(auth.uid())
               OR public.owns_accommodation(m.accommodation_id)))
);

CREATE TRIGGER maintenance_quotes_updated_at
BEFORE UPDATE ON public.maintenance_quotes
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_maintenance_quotes_request ON public.maintenance_quotes(request_id);

-- 3. Audit every quotation event onto the job timeline
CREATE OR REPLACE FUNCTION public.tg_maintenance_quote_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _actor uuid := auth.uid(); _email text := public._actor_email(); _who text;
BEGIN
  _who := COALESCE(NEW.provider_name, (SELECT name FROM public.service_providers WHERE id = NEW.provider_id), 'a contractor');

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.maintenance_request_audit (request_id, action, actor_user_id, actor_email, summary, new_value)
    VALUES (NEW.request_id, 'quote_received', _actor, _email,
            'Quotation received from ' || _who || ' for R ' || to_char(NEW.amount, 'FM999G999G990D00'),
            jsonb_build_object('quote_id', NEW.id, 'amount', NEW.amount, 'provider', _who));
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.maintenance_request_audit (request_id, action, actor_user_id, actor_email, summary, old_value, new_value)
    VALUES (NEW.request_id, 'quote_' || NEW.status, _actor, _email,
            CASE NEW.status
              WHEN 'accepted' THEN 'Quotation from ' || _who || ' accepted (R ' || to_char(NEW.amount, 'FM999G999G990D00') || ')'
              WHEN 'declined' THEN 'Quotation from ' || _who || ' declined' || COALESCE(' — ' || NEW.decision_reason, '')
              ELSE 'Quotation from ' || _who || ' marked ' || NEW.status
            END,
            jsonb_build_object('status', OLD.status),
            jsonb_build_object('quote_id', NEW.id, 'status', NEW.status, 'reason', NEW.decision_reason));
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER tg_maintenance_quote_audit
AFTER INSERT OR UPDATE ON public.maintenance_quotes
FOR EACH ROW EXECUTE FUNCTION public.tg_maintenance_quote_audit();

-- 4. Landlord decision on a specific quotation
CREATE OR REPLACE FUNCTION public.decide_quote(_quote_id uuid, _approve boolean, _reason text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _req uuid; _acc uuid; _amount numeric; _provider uuid;
BEGIN
  SELECT q.request_id, m.accommodation_id, q.amount, q.provider_id
    INTO _req, _acc, _amount, _provider
  FROM public.maintenance_quotes q
  JOIN public.maintenance_requests m ON m.id = q.request_id
  WHERE q.id = _quote_id;

  IF _req IS NULL THEN RAISE EXCEPTION 'Quotation not found'; END IF;
  IF NOT (public.is_portfolio_admin() OR public.has_role(auth.uid(),'finance_officer')
          OR public.owns_accommodation(_acc) OR public.is_maintenance_operator(auth.uid())) THEN
    RAISE EXCEPTION 'You cannot decide on this quotation';
  END IF;

  UPDATE public.maintenance_quotes
     SET status = CASE WHEN _approve THEN 'accepted' ELSE 'declined' END,
         decision_reason = NULLIF(btrim(_reason), ''),
         decided_at = now(), decided_by = auth.uid()
   WHERE id = _quote_id;

  IF _approve THEN
    UPDATE public.maintenance_quotes
       SET status = 'declined',
           decision_reason = COALESCE(decision_reason, 'Another quotation was accepted'),
           decided_at = now(), decided_by = auth.uid()
     WHERE request_id = _req AND id <> _quote_id AND status = 'submitted';

    UPDATE public.maintenance_requests
       SET quote_status = 'approved', quote_amount = _amount, quoted_cost = _amount,
           quote_decided_at = now(), quote_decided_by = auth.uid(),
           quote_decision_notes = NULLIF(btrim(_reason), ''),
           assigned_provider_id = COALESCE(_provider, assigned_provider_id),
           job_card_number = COALESCE(job_card_number, public.next_job_card_number()),
           status = CASE WHEN status IN ('open'::maintenance_status,'assigned'::maintenance_status)
                         THEN 'in_progress'::maintenance_status ELSE status END,
           updated_at = now()
     WHERE id = _req;
  ELSIF NOT EXISTS (SELECT 1 FROM public.maintenance_quotes WHERE request_id = _req AND status = 'submitted') THEN
    UPDATE public.maintenance_requests
       SET quote_status = 'declined', quote_decided_at = now(), quote_decided_by = auth.uid(),
           quote_decision_notes = NULLIF(btrim(_reason), ''), updated_at = now()
     WHERE id = _req;
  END IF;

  RETURN _quote_id;
END $$;

REVOKE EXECUTE ON FUNCTION public.decide_quote(uuid, boolean, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.decide_quote(uuid, boolean, text) TO authenticated;

-- 5. Provider document checklist + verification reasons
CREATE TABLE public.provider_document_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_type text NOT NULL UNIQUE,
  label text NOT NULL,
  description text,
  is_required boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.provider_document_requirements TO authenticated;
GRANT ALL ON public.provider_document_requirements TO service_role;
ALTER TABLE public.provider_document_requirements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "everyone signed in reads the checklist" ON public.provider_document_requirements
FOR SELECT TO authenticated USING (true);
CREATE POLICY "admins manage the checklist" ON public.provider_document_requirements
FOR ALL TO authenticated USING (public.is_portfolio_admin()) WITH CHECK (public.is_portfolio_admin());

CREATE TRIGGER provider_document_requirements_updated_at
BEFORE UPDATE ON public.provider_document_requirements
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.provider_document_requirements (doc_type, label, description, is_required, sort_order) VALUES
  ('public_liability', 'Public liability insurance', 'Cover of at least R1 000 000, valid for the current period.', true, 1),
  ('tax_clearance', 'Tax clearance / good standing', 'SARS tax compliance status letter or PIN.', true, 2),
  ('company_registration', 'Company registration (CIPC)', 'CIPC registration certificate for the trading entity.', true, 3),
  ('id_document', 'ID of the responsible person', 'ID or passport of the owner or accountable manager.', true, 4),
  ('trade_certificate', 'Trade certificate / qualification', 'Wireman''s licence, plumbing PIRB, or equivalent for the trade.', true, 5),
  ('bank_confirmation', 'Bank confirmation letter', 'Not older than three months, in the trading name.', true, 6),
  ('bbbee_certificate', 'B-BBEE certificate or affidavit', 'Used for reporting only — not required to be approved.', false, 7);

ALTER TABLE public.provider_compliance_documents
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending','approved','rejected')),
  ADD COLUMN IF NOT EXISTS review_reason text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid;

CREATE OR REPLACE FUNCTION public.review_provider_document(_document_id uuid, _approve boolean, _reason text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _id uuid; _owner uuid; _title text;
BEGIN
  IF NOT public.is_portfolio_admin() THEN
    RAISE EXCEPTION 'Only an administrator can approve or reject provider documents';
  END IF;
  IF NOT _approve AND NULLIF(btrim(COALESCE(_reason,'')), '') IS NULL THEN
    RAISE EXCEPTION 'Give a reason when rejecting a document';
  END IF;

  UPDATE public.provider_compliance_documents
     SET review_status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
         review_reason = NULLIF(btrim(_reason), ''),
         reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
   WHERE id = _document_id
  RETURNING id, user_id, COALESCE(title, doc_type) INTO _id, _owner, _title;

  IF _id IS NULL THEN RAISE EXCEPTION 'Document not found'; END IF;

  IF _owner IS NOT NULL THEN
    PERFORM public._notify_users(ARRAY[_owner], 'compliance',
      CASE WHEN _approve THEN 'doc_approved' ELSE 'doc_rejected' END,
      CASE WHEN _approve THEN 'Document approved: ' || _title ELSE 'Document needs attention: ' || _title END,
      CASE WHEN _approve THEN 'Your document was approved.'
           ELSE 'Your document was rejected — ' || COALESCE(NULLIF(btrim(_reason),''), 'please re-upload a valid copy.') END,
      '/admin/provider-dashboard', jsonb_build_object('document_id', _id));
  END IF;

  RETURN _id;
END $$;

REVOKE EXECUTE ON FUNCTION public.review_provider_document(uuid, boolean, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.review_provider_document(uuid, boolean, text) TO authenticated;
