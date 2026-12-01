
-- 1. Configurable funding categories
CREATE TABLE public.pay_funding_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  name text NOT NULL,
  description text,
  funder_id uuid REFERENCES public.funders(id) ON DELETE CASCADE,
  eligible_beneficiaries text[] NOT NULL DEFAULT '{}',
  max_allocation numeric,
  payment_frequency text NOT NULL DEFAULT 'monthly',
  payment_destination text NOT NULL DEFAULT 'student',
  requires_approval boolean NOT NULL DEFAULT true,
  cash_withdrawal_allowed boolean NOT NULL DEFAULT false,
  merchant_restricted boolean NOT NULL DEFAULT false,
  start_date date,
  end_date date,
  documents_required text[] NOT NULL DEFAULT '{}',
  transfers_allowed boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 100,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX pay_funding_categories_code_scope
  ON public.pay_funding_categories (code, COALESCE(funder_id, '00000000-0000-0000-0000-000000000000'::uuid));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_funding_categories TO authenticated;
GRANT ALL ON public.pay_funding_categories TO service_role;
ALTER TABLE public.pay_funding_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users can read funding categories"
  ON public.pay_funding_categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "Pay operators and funders manage funding categories"
  ON public.pay_funding_categories FOR ALL TO authenticated
  USING (public.is_pay_operator() OR (funder_id IS NOT NULL AND public.owns_funder(funder_id)))
  WITH CHECK (public.is_pay_operator() OR (funder_id IS NOT NULL AND public.owns_funder(funder_id)));

-- 2. Student funding profiles
CREATE TABLE public.pay_student_funding_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  funder_id uuid NOT NULL REFERENCES public.funders(id) ON DELETE RESTRICT,
  university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL,
  escrow_account_id uuid REFERENCES public.pay_escrow_accounts(id) ON DELETE SET NULL,
  accommodation_id uuid REFERENCES public.accommodations(id) ON DELETE SET NULL,
  academic_year integer NOT NULL,
  funding_programme text,
  qualification text,
  faculty text,
  year_of_study integer,
  residence_status text NOT NULL DEFAULT 'resident'
    CHECK (residence_status IN ('resident','non_resident','unknown')),
  funding_status text NOT NULL DEFAULT 'active'
    CHECK (funding_status IN ('draft','active','suspended','withdrawn','completed','expired')),
  suspension_reason text,
  funding_start date,
  funding_end date,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, funder_id, academic_year)
);
CREATE INDEX pay_sfp_university_year ON public.pay_student_funding_profiles (university_id, academic_year);
CREATE INDEX pay_sfp_funder_year ON public.pay_student_funding_profiles (funder_id, academic_year);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_student_funding_profiles TO authenticated;
GRANT ALL ON public.pay_student_funding_profiles TO service_role;
ALTER TABLE public.pay_student_funding_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Scoped read of student funding profiles"
  ON public.pay_student_funding_profiles FOR SELECT TO authenticated
  USING (
    public.is_pay_operator()
    OR public.owns_funder(funder_id)
    OR (university_id IS NOT NULL AND public.staff_scope_university(university_id))
    OR public.is_student_owner(student_id)
  );
CREATE POLICY "Pay operators, funders and university staff manage profiles"
  ON public.pay_student_funding_profiles FOR ALL TO authenticated
  USING (
    public.is_pay_operator()
    OR public.owns_funder(funder_id)
    OR (university_id IS NOT NULL AND public.can_manage_university(university_id))
  )
  WITH CHECK (
    public.is_pay_operator()
    OR public.owns_funder(funder_id)
    OR (university_id IS NOT NULL AND public.can_manage_university(university_id))
  );

-- 3. Funding allocations per student per category
CREATE TABLE public.pay_funding_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.pay_student_funding_profiles(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.pay_funding_categories(id) ON DELETE RESTRICT,
  approved_amount numeric NOT NULL DEFAULT 0 CHECK (approved_amount >= 0),
  adjustments numeric NOT NULL DEFAULT 0,
  committed_amount numeric NOT NULL DEFAULT 0 CHECK (committed_amount >= 0),
  paid_amount numeric NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  reversed_amount numeric NOT NULL DEFAULT 0 CHECK (reversed_amount >= 0),
  expired_amount numeric NOT NULL DEFAULT 0 CHECK (expired_amount >= 0),
  payment_frequency text NOT NULL DEFAULT 'monthly',
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','suspended','closed','expired')),
  suspension_reason text,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (profile_id, category_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pay_funding_allocations TO authenticated;
GRANT ALL ON public.pay_funding_allocations TO service_role;
ALTER TABLE public.pay_funding_allocations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Scoped read of funding allocations"
  ON public.pay_funding_allocations FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.pay_student_funding_profiles p
    WHERE p.id = profile_id AND (
      public.is_pay_operator()
      OR public.owns_funder(p.funder_id)
      OR (p.university_id IS NOT NULL AND public.staff_scope_university(p.university_id))
      OR public.is_student_owner(p.student_id)
    )
  ));
CREATE POLICY "Scoped management of funding allocations"
  ON public.pay_funding_allocations FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.pay_student_funding_profiles p
    WHERE p.id = profile_id AND (
      public.is_pay_operator()
      OR public.owns_funder(p.funder_id)
      OR (p.university_id IS NOT NULL AND public.can_manage_university(p.university_id))
    )
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.pay_student_funding_profiles p
    WHERE p.id = profile_id AND (
      public.is_pay_operator()
      OR public.owns_funder(p.funder_id)
      OR (p.university_id IS NOT NULL AND public.can_manage_university(p.university_id))
    )
  ));

-- 4. Student funding ledger
CREATE TABLE public.pay_student_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.pay_student_funding_profiles(id) ON DELETE CASCADE,
  allocation_id uuid REFERENCES public.pay_funding_allocations(id) ON DELETE SET NULL,
  entry_type text NOT NULL CHECK (entry_type IN (
    'allocation','adjustment','commitment','payment','reversal','refund','expiry','reallocation_in','reallocation_out','suspension','reinstatement'
  )),
  amount numeric NOT NULL DEFAULT 0,
  description text,
  reference text,
  source_table text,
  source_id uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pay_student_ledger_profile ON public.pay_student_ledger_entries (profile_id, created_at DESC);

GRANT SELECT, INSERT ON public.pay_student_ledger_entries TO authenticated;
GRANT ALL ON public.pay_student_ledger_entries TO service_role;
ALTER TABLE public.pay_student_ledger_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Scoped read of student ledger"
  ON public.pay_student_ledger_entries FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.pay_student_funding_profiles p
    WHERE p.id = profile_id AND (
      public.is_pay_operator()
      OR public.owns_funder(p.funder_id)
      OR (p.university_id IS NOT NULL AND public.staff_scope_university(p.university_id))
      OR public.is_student_owner(p.student_id)
    )
  ));
CREATE POLICY "Scoped writes to student ledger"
  ON public.pay_student_ledger_entries FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.pay_student_funding_profiles p
    WHERE p.id = profile_id AND (
      public.is_pay_operator()
      OR public.owns_funder(p.funder_id)
      OR (p.university_id IS NOT NULL AND public.can_manage_university(p.university_id))
    )
  ));

-- timestamps
CREATE TRIGGER pay_funding_categories_updated BEFORE UPDATE ON public.pay_funding_categories
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER pay_student_funding_profiles_updated BEFORE UPDATE ON public.pay_student_funding_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER pay_funding_allocations_updated BEFORE UPDATE ON public.pay_funding_allocations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- standard categories
INSERT INTO public.pay_funding_categories
  (code, name, description, eligible_beneficiaries, payment_frequency, payment_destination, cash_withdrawal_allowed, merchant_restricted, transfers_allowed, sort_order)
VALUES
  ('accommodation','Accommodation','Payment of approved student accommodation','{accommodation_provider,university_residence}','monthly','accommodation_provider',false,false,false,10),
  ('living','Living Expenses','Food, toiletries, personal expenses and basic living support','{student}','monthly','student',true,false,false,20),
  ('transport','Transport Allowance','Travel between residence and campus for qualifying students','{student,transport_provider}','monthly','student',true,false,false,30),
  ('books','Books, Laptops and Academic Tools','Books, devices, software and academic equipment','{merchant,university_bookstore}','once_off','merchant',false,true,false,40),
  ('practical','Practical / Off-Campus Allowance','Work-integrated learning, clinical placements and fieldwork','{student,accommodation_provider,transport_provider,employer}','term',  'student',false,false,false,50),
  ('tuition','Tuition Fees','Tuition and registration fees paid to the institution','{university}','term','university',false,false,false,60),
  ('other','Other Approved Funding','Any other funder-approved support','{student,merchant,university}','once_off','student',false,false,false,90);
