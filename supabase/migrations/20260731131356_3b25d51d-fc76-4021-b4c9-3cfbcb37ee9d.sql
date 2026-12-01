-- Unique guard so monthly invoicing is idempotent
CREATE UNIQUE INDEX IF NOT EXISTS invoices_allocation_period_uidx
  ON public.invoices (allocation_id, period_month)
  WHERE allocation_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.generate_monthly_invoices(_period date DEFAULT date_trunc('month', now())::date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _period_start date := date_trunc('month', _period)::date;
  _period_end date := (date_trunc('month', _period) + interval '1 month - 1 day')::date;
  _created integer := 0;
BEGIN
  WITH ins AS (
    INSERT INTO public.invoices (
      student_id, accommodation_id, allocation_id, period_month,
      issue_date, due_date, amount, amount_paid, status, reference, notes
    )
    SELECT
      a.student_id,
      r.accommodation_id,
      a.id,
      _period_start,
      _period_start,
      _period_start + 6,
      a.monthly_rate,
      0,
      'issued',
      'INV-' || to_char(_period_start, 'YYYYMM') || '-' || upper(substr(replace(a.id::text, '-', ''), 1, 6)),
      'Auto-generated monthly rent invoice'
    FROM public.allocations a
    JOIN public.rooms r ON r.id = a.room_id
    WHERE a.status = 'active'
      AND a.lease_start <= _period_end
      AND a.lease_end >= _period_start
      AND COALESCE(a.monthly_rate, 0) > 0
    ON CONFLICT (allocation_id, period_month) WHERE allocation_id IS NOT NULL DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO _created FROM ins;

  RETURN _created;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_monthly_invoices(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_monthly_invoices(date) TO service_role;

CREATE OR REPLACE FUNCTION public.send_invoice_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _sent integer := 0;
  _rec record;
  _uid uuid;
BEGIN
  -- Flag anything unpaid past its due date
  UPDATE public.invoices
     SET status = 'overdue'
   WHERE status IN ('issued', 'part_paid')
     AND due_date IS NOT NULL
     AND due_date < current_date
     AND COALESCE(amount_paid, 0) < amount;

  FOR _rec IN
    SELECT i.id, i.student_id, i.reference, i.amount, i.amount_paid, i.due_date, i.period_month
      FROM public.invoices i
     WHERE i.status IN ('issued', 'part_paid', 'overdue')
       AND COALESCE(i.amount_paid, 0) < i.amount
       AND i.issue_date <= current_date
       AND NOT EXISTS (
         SELECT 1 FROM public.notifications n
          WHERE n.event_type = 'invoice_reminder'
            AND n.metadata ->> 'invoice_id' = i.id::text
            AND n.created_at >= current_date
       )
     LIMIT 2000
  LOOP
    _uid := public._student_user_id(_rec.student_id);
    IF _uid IS NULL THEN CONTINUE; END IF;

    PERFORM public._notify_users(
      ARRAY[_uid],
      'finance',
      'invoice_reminder',
      'Rent payment outstanding',
      'Invoice ' || COALESCE(_rec.reference, left(_rec.id::text, 8)) || ' for ' ||
        to_char(_rec.period_month, 'Mon YYYY') || ' has an outstanding balance of R' ||
        to_char(_rec.amount - COALESCE(_rec.amount_paid, 0), 'FM999999990.00') ||
        CASE WHEN _rec.due_date IS NOT NULL AND _rec.due_date < current_date
             THEN ' and is now overdue.' ELSE '. Please settle it by ' || to_char(_rec.due_date, 'DD Mon YYYY') || '.' END,
      '/portal',
      jsonb_build_object('invoice_id', _rec.id)
    );
    _sent := _sent + 1;
  END LOOP;

  RETURN _sent;
END;
$$;

REVOKE ALL ON FUNCTION public.send_invoice_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_invoice_reminders() TO service_role;