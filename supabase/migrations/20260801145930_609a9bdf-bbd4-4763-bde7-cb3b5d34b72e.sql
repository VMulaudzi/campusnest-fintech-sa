
CREATE TABLE public.lease_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accommodation_id uuid NOT NULL REFERENCES public.accommodations(id) ON DELETE CASCADE,
  doc_type text NOT NULL DEFAULT 'lease',
  title text NOT NULL,
  version text NOT NULL DEFAULT 'v1',
  body_markdown text,
  file_path text,
  file_name text,
  is_active boolean NOT NULL DEFAULT true,
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.lease_documents TO authenticated;
GRANT ALL ON public.lease_documents TO service_role;
ALTER TABLE public.lease_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "lease_docs_read_active" ON public.lease_documents
  FOR SELECT TO authenticated USING (is_active OR public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin());

CREATE POLICY "lease_docs_insert_owner" ON public.lease_documents
  FOR INSERT TO authenticated
  WITH CHECK (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin());

CREATE POLICY "lease_docs_update_owner" ON public.lease_documents
  FOR UPDATE TO authenticated
  USING (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin())
  WITH CHECK (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin());

CREATE POLICY "lease_docs_delete_owner" ON public.lease_documents
  FOR DELETE TO authenticated
  USING (public.owns_accommodation(accommodation_id) OR public.is_portfolio_admin());

CREATE TRIGGER trg_lease_documents_updated_at
  BEFORE UPDATE ON public.lease_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.lease_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lease_document_id uuid NOT NULL REFERENCES public.lease_documents(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  signature_name text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lease_document_id, user_id)
);

GRANT SELECT, INSERT ON public.lease_acceptances TO authenticated;
GRANT ALL ON public.lease_acceptances TO service_role;
ALTER TABLE public.lease_acceptances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "lease_accept_select_own_or_owner" ON public.lease_acceptances
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_portfolio_admin()
    OR EXISTS (
      SELECT 1 FROM public.lease_documents d
      WHERE d.id = lease_acceptances.lease_document_id
        AND public.owns_accommodation(d.accommodation_id)
    )
  );

CREATE POLICY "lease_accept_insert_self" ON public.lease_acceptances
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE TRIGGER trg_lease_acceptances_updated_at
  BEFORE UPDATE ON public.lease_acceptances
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_lease_documents_accommodation ON public.lease_documents(accommodation_id);
CREATE INDEX idx_lease_acceptances_user ON public.lease_acceptances(user_id);

INSERT INTO public.lease_documents (accommodation_id, doc_type, title, version, body_markdown)
SELECT a.id, 'lease', 'Lease Agreement — ' || a.name, 'v1',
'# LEASE AGREEMENT

Entered into by and between **Tar Capital (Pty) Ltd** (Registration Number: 2015/140508/07), herein represented by **Avhashoni E Matakanye** in his/her capacity as Director (the "**Lessor**")

AND the student named below (the "**Lessee**"), whose full name, ID number and physical address are recorded on acceptance of this agreement.

Required annexures: ID copy, proof of address, proof of registration, proof of funding.

## PREAMBLE

WHEREAS the Lessor has agreed to let residential accommodation for allocation and use by University of Venda students.

WHEREAS the Lessee is a registered student with the University of Venda for the current academic year.

WHEREAS the Lessee is fully funded by a bursary funder recognised and administered by the University of Venda.

AND WHEREAS all parties agree to the arrangements below.

## 1. COMMENCEMENT AND DURATION

1.1 This Agreement commences on the date of acceptance by the party accepting last and expires at the end of the academic year, subject to verification by the Lessor of all information including confirmation of registration and funding with the University of Venda.

## 2. DESCRIPTION OF THE BUILDING

2.1 The Lessee leases a single or sharing room, with all furniture, at ' || COALESCE(a.address, a.name) || ' (' || a.name || ').

2.2 The building is accredited by the University of Venda to provide accommodation to registered students.

2.3 The building is also leased by other registered students of the University of Venda.

## 3. OBLIGATIONS OF THE LESSOR

3.1 The Lessor shall let a furnished room with access to communal facilities such as kitchens, ablutions, TVs and other communal facilities at the discretion of the Lessor.

3.2 The Lessor shall ensure the accommodation is handed over in a condition suitable for accommodating students.

3.3 Terms and conditions on electricity, water, Wi-Fi and security services are as detailed in the accreditation conditions.

3.4 The Lessor shall communicate any challenges affecting the operability of the building to the Lessee in writing.

3.5 The Lessor shall repair and maintain the building so that it remains in a stable condition.

3.6 The Lessor shall use best efforts to resolve any service-related issues.

### 3.7 Transport services

3.7.1 The Lessor shall provide transport services to and from the building to the University of Venda campus.

3.7.2 The Lessor shall publish the transport schedule from time to time, taking the needs of all residents into consideration.

3.7.3 The Lessee shall plan and arrange their times alongside the published transport schedule.

### 3.8 Back-up services

3.8.1 The Lessor shall provide back-up electricity, water and Wi-Fi.

3.8.2 The Lessee acknowledges that back-up services shall not be of the same quality or quantity as primary services provided by the municipality, Eskom, the University of Venda or any other public provider.

3.8.3 The Lessee shall comply with instructions on how to use back-up services.

## 4. RESPONSIBILITIES OF THE LESSEE

### 4.1 Payment of rental amount

4.1.1 The Lessee is responsible for payment of the monthly rental amount recorded in their allocation, for the full lease period.

4.1.2 The Lessee shall register with the nominated payment agent for administration of monthly rental.

4.1.3 The Lessee shall release payments through the nominated payment agent by the 7th of each month.

4.1.4 The Lessee shall contact the Lessor through the Operations Manager to report any service-related issues.

### 4.2 Vandalism and misuse of property and services

4.2.1 The Lessee shall not vandalise any property in the building. Vandalism is criminal conduct and may be prosecuted.

4.2.2 The Lessee shall not tamper with building equipment or services, including electrical, plumbing, fixtures or any other installation.

### 4.3 Conduct in relation to other tenants

4.3.1 The Lessee shall conduct themselves with due care for other tenants.

4.3.2 The Lessee shall not interrupt other tenants, including through excessive noise, loud music, or preventing others from using common areas and facilities.

4.3.3 The Lessee shall keep common areas and rooms clean and tidy after use.

### 4.4 Visitation and visiting hours

4.4.1 All visitors must be accompanied at all times by the Lessee.

4.4.2 The Lessee must report and register every visitor with security.

4.4.3 Visitors must vacate the building by 21:00 on the day of the visit.

4.4.4 No sleepovers are allowed unless permitted in writing by the University of Venda Housing Department and communicated to the Lessor.

4.4.5 The Lessee is responsible for ensuring visitors comply with all the Lessee''s obligations under this Agreement.

4.4.6 The Lessee bears unlimited liability for the actions of their visitors.

### 4.5 Reporting of incidents

4.5.1 The Lessee shall report service interruptions or any matter affecting them to the Operations Manager in writing.

### 4.6 Use of substances

4.6.1 The Lessee undertakes not to consume alcohol or take substances such as drugs in or around the building.

4.6.2 The Lessee undertakes not to smoke in rooms or common areas, except in designated facilities.

4.6.3 Smoking and substance use in the building is strictly prohibited; offenders may be expelled and the lease terminated with immediate effect.

### 4.7 Conduct in relation to management and staff

4.7.1 The Lessee shall respect management and staff and shall not impair their dignity.

4.7.2 The Lessee shall adhere to all instructions issued by the Lessor or its employees.

4.7.3 The Lessee shall deal with staff courteously and refrain from rudeness.

## 5. REPAIRS AND MAINTENANCE

5.1 The Lessor is responsible for all minor and major repairs and maintenance of the facilities.

## 6. DEFAULT / DEFECTS

6.1 The Lessor is liable to fix all defects reported by students.

6.2 Defects must be reported in writing, and the Lessor must be given 14 days to fix them.

## 7. TERMINATION

7.1 This Agreement terminates automatically at the end of the lease period unless renewed in writing 30 days before termination.

7.2 The Lessor may terminate immediately, without notice, if the Lessee fails to release rental amounts. In such an event the Lessee remains liable for rentals for the entire rental period.

7.3 The Lessor may terminate this Agreement on the advice of the University of Venda or the funder.

7.4 Failure by the Lessee to meet the obligations in Clause 4 is a ground for termination.

## 8. RULES AND RESTRICTIONS

8.1 Access to the facility and activities there are governed by the Lessor''s house rules, which are published alongside this agreement and accepted by the Lessee.

## 9. DISPUTE RESOLUTION

9.1 The parties shall first try to resolve any dispute amicably.

9.2 If unresolved, either party may approach the University of Venda Department of Housing.

9.3 If mediation fails, either party may approach a court of competent jurisdiction.

## 10. CONFIDENTIALITY

10.1 The parties agree to keep confidential information confidential.

10.2 The parties agree to comply with all data laws, in particular the Protection of Personal Information Act No. 4 of 2013.

## 11. VARIATIONS

No variation, addition or cancellation of this Agreement is of any force or effect unless recorded in writing and signed by or on behalf of both parties.

## 12. DOMICILIA AND NOTICES

**LESSOR**
Tar Capital (Pty) Ltd
45 Thohoyandou P East, Thavha Street, Thohoyandou, 0950
Tel / Cell: 082 962 6409
Email: tarcapital@icloud.com

**LESSEE**
The postal address, physical address, telephone number and email address recorded on the Lessee''s profile at the time of acceptance.

## ACCEPTANCE

By typing their full name and accepting electronically, the Lessee confirms they have read, understood and agree to be bound by this Lease Agreement. The electronic acceptance, date, time and device details are recorded as the Lessee''s signature.'
FROM public.accommodations a
WHERE a.name IN ('Fulo 45 P', 'Fulo 885 P');

INSERT INTO public.lease_documents (accommodation_id, doc_type, title, version, body_markdown)
SELECT a.id, 'house_rules', 'House Rules — ' || a.name, 'v1',
'# HOUSE RULES — ' || a.name || '

These house rules form part of the Lease Agreement between Tar Capital (Pty) Ltd and the resident. Breach of any rule may lead to disciplinary action, expulsion from the building and termination of the lease.

## 1. Rooms and property

1.1 Keep your room and all furniture in good condition. Damage beyond fair wear and tear is for the resident''s account.

1.2 Do not vandalise or tamper with building equipment or services (electrical, plumbing, fixtures, fire equipment, Wi-Fi installations).

1.3 Report all defects and service interruptions in writing through the Grow-Link maintenance channel; the Lessor has 14 days to attend to reported defects.

## 2. Common areas

2.1 Kitchens, ablutions, study areas and TV rooms are shared. Clean up immediately after use.

2.2 Do not block or occupy common areas in a way that prevents other residents from using them.

## 3. Noise and conduct

3.1 No excessive noise or loud music at any time; quiet hours apply from 22:00 to 06:00.

3.2 Treat other residents, management and staff with respect. Rudeness or conduct that impairs the dignity of staff is prohibited.

3.3 Follow all reasonable instructions issued by the Lessor and its employees.

## 4. Visitors

4.1 Every visitor must be registered with security on arrival and must be accompanied by the resident at all times.

4.2 Visitors must leave the building by 21:00 on the day of the visit.

4.3 No sleepovers without written permission from the University of Venda Housing Department, communicated to the Lessor.

4.4 The resident carries unlimited liability for the conduct of their visitors.

## 5. Substances

5.1 No alcohol or drugs in or around the building.

5.2 No smoking in rooms or common areas; smoking is only permitted in designated areas.

5.3 Offenders may be expelled and their lease terminated with immediate effect.

## 6. Safety and security

6.1 Do not share access cards, keys or gate codes.

6.2 Do not prop open security doors or gates.

6.3 Report lost keys or access cards immediately.

6.4 Fire equipment may only be used in an emergency.

## 7. Services

7.1 Back-up electricity, water and Wi-Fi are provided but will not match the quality or quantity of primary municipal, Eskom or university services.

7.2 Use back-up services strictly according to the instructions issued.

7.3 Transport to and from campus runs on the published schedule; plan your times around it.

## 8. Payments

8.1 Rental must be released through the nominated payment agent by the 7th of each month.

8.2 Non-payment may lead to immediate termination while remaining liable for the full rental period.

## 9. Inspections

9.1 Intake and exit asset verifications are compulsory. Residents must be present or represented.

9.2 Missing or damaged items recorded at exit are recovered from the resident.

## ACCEPTANCE

By typing their full name and accepting electronically, the resident confirms they have read, understood and agree to comply with these House Rules.'
FROM public.accommodations a
WHERE a.name IN ('Fulo 45 P', 'Fulo 885 P');
