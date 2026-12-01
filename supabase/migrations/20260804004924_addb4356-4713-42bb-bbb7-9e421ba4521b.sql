DROP POLICY IF EXISTS "Schedule lines follow the schedule" ON public.pay_schedule_items;

CREATE POLICY "Schedule lines follow the schedule"
  ON public.pay_schedule_items FOR SELECT TO authenticated
  USING (
    public.is_pay_operator()
    OR EXISTS (
      SELECT 1 FROM public.pay_schedules s
      WHERE s.id = pay_schedule_items.schedule_id
        AND (
          public.is_student_owner(s.student_id)
          OR (s.merchant_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.pay_merchants m
            WHERE m.id = s.merchant_id AND m.owner_user_id = auth.uid()
          ))
        )
    )
  );