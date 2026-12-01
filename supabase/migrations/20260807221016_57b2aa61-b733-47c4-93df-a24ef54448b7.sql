CREATE POLICY "provider updates own residence students"
ON public.students
FOR UPDATE
TO authenticated
USING (
  has_role(auth.uid(), 'accommodation_provider'::app_role)
  AND public.is_verified_provider()
  AND public.provider_sees_student(id)
)
WITH CHECK (
  has_role(auth.uid(), 'accommodation_provider'::app_role)
  AND public.is_verified_provider()
  AND public.provider_sees_student(id)
);