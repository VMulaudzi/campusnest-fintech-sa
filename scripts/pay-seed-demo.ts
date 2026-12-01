/**
 * Populates Grow-Link Pay with a second, fuller worked example so every screen
 * has data: escrow accounts in different states, a monthly batch, payments in
 * each stage of the release journey.
 * Run with: bun scripts/pay-seed-demo.ts
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import * as escrow from "@/lib/pay-escrow.server";
import * as batches from "@/lib/pay-batches.server";
import * as payments from "@/lib/pay-payments.server";

const db = supabaseAdmin as any;

const ctx = {
  supabase: db,
  userId: "455b8a99-8eb0-4890-9a13-3e70be421217",
  claims: { email: "andymatakanye@me.com" },
};
// Second admin, needed for maker-checker steps.
const ctx2 = {
  supabase: db,
  userId: "3b2aab1d-7d31-494f-88b4-7680090f4dc6",
  claims: { email: "theme.audit.admin@growlink.test" },
};

const EDUVOS = "80640c27-6f7d-4d41-9350-c9c996e27fbb";
const UNIVEN = "7655fe98-b390-45a3-8d97-213fa5531cc3";
const ESKOM = "d02a8d9c-c603-44e4-8bef-d282404bddf1";
const SAFCOL = "2bffc133-3450-4c79-a852-53afecb82627";
const PERIOD = "2026-09-01";
const CODE = "ESKOM-2026-EDUVOS";

const log = (step: string, detail: unknown) =>
  console.log(`\n== ${step}\n${JSON.stringify(detail, null, 2)}`);

const students = [
  { id: "0b83e177-da98-48b6-86d3-ee083b317c7a", name: "THEKGEDI MOGALE", no: "260678", email: "tmmogale.21@gmail.com", phone: "0698506164" },
  { id: "81695d98-1533-4fb5-85bb-7c9d1ca3c434", name: "Lelethu Ntamo", no: "467890", email: "talitantamo29@gmail.com", phone: "0652334607" },
  { id: "4e0e86cf-6125-4e82-b6f4-72c2429f1145", name: "Mbali Nokuthula Sithole", no: "456789", email: "nokuthulambali486@gmail.com", phone: "0791207136" },
  { id: "a3919666-0566-4987-803b-518e8d0eee46", name: "Neo Tsholo", no: "258996", email: "neotsholo11@icloud.com", phone: "0817300909" },
];

async function verifyBank(studentId: string, holder: string, last4: string, bank: string) {
  await db
    .from("pay_student_bank_accounts")
    .upsert(
      {
        student_id: studentId,
        bank_name: bank,
        account_holder: holder,
        account_number_last4: last4,
        branch_code: "250655",
        account_type: "savings",
        status: "pending",
        created_by: ctx.userId,
      },
      { onConflict: "student_id" },
    );
  await db
    .from("pay_student_bank_accounts")
    .update({ status: "verified", verified_at: new Date().toISOString(), verified_by: ctx2.userId, failure_reason: null, hold_reason: null })
    .eq("student_id", studentId);
}

async function main() {
  /* ---- 1. Eskom programme escrow account (full journey) ---- */
  const existing = await db.from("pay_escrow_accounts").select("id").eq("programme_code", CODE).maybeSingle();
  let accountId = existing.data?.id as string | undefined;
  if (!accountId) {
    const saved = await escrow.saveProgrammeAccount(ctx, {
      name: "Eskom Bursary Programme 2026 — Eduvos",
      purpose: "Eskom engineering bursary: accommodation, living allowance, books and transport.",
      funderId: ESKOM,
      universityId: EDUVOS,
      programmeCode: CODE,
      academicYear: "2026",
      bankName: "Absa",
      accountHolder: "Eskom Development Foundation",
      accountNumberLast4: "8820",
      branchCode: "632005",
      currency: "ZAR",
      openingBalance: 0,
    } as any);
    accountId = saved.id;
    log("1a escrow account created", saved);
    log("1b submitted for verification", await escrow.submitProgrammeAccount(ctx, accountId!));
    log(
      "1c activated by finance",
      await escrow.decideProgrammeAccount(ctx2, {
        accountId,
        decision: "activate",
        notes: "Mandate and bank confirmation letter verified.",
      }),
    );
    log(
      "1d opening deposit",
      await escrow.depositToEscrow(ctx, {
        accountId,
        amount: 800000,
        reference: "ESKOM-DEP-2026-09",
        description: "September 2026 programme funding",
      }),
    );
  } else {
    log("1 escrow account already present", { accountId });
  }

  /* ---- 2. Safcol account left awaiting verification (pipeline state) ---- */
  const safcolCode = "SAFCOL-2026-UNIVEN";
  const safcolExisting = await db.from("pay_escrow_accounts").select("id").eq("programme_code", safcolCode).maybeSingle();
  if (!safcolExisting.data) {
    const s = await escrow.saveProgrammeAccount(ctx, {
      name: "Safcol Forestry Bursary 2026 — University of Venda",
      purpose: "Safcol forestry bursary: tuition and accommodation only.",
      funderId: SAFCOL,
      universityId: UNIVEN,
      programmeCode: safcolCode,
      academicYear: "2026",
      bankName: "Nedbank",
      accountHolder: "Safcol Bursary Fund",
      accountNumberLast4: "1174",
      branchCode: "198765",
      currency: "ZAR",
      openingBalance: 0,
    } as any);
    log("2 Safcol account submitted, awaiting verification", await escrow.submitProgrammeAccount(ctx, s.id));
  }

  /* ---- 3. Fee rule for the Eskom programme ---- */
  const feeExists = await db.from("pay_fee_rules").select("id").eq("programme_code", CODE).maybeSingle();
  if (!feeExists.data) {
    const { data: fee, error } = await db
      .from("pay_fee_rules")
      .insert({
        name: "Eskom programme platform fee",
        scope_type: "programme",
        funder_id: ESKOM,
        university_id: EDUVOS,
        programme_code: CODE,
        fee_type: "percentage",
        fee_value: 2.5,
        fee_payer: "funder",
        vat_treatment: "inclusive",
        effective_from: "2026-09-01",
        priority: 10,
        is_active: true,
        notes: "2.5% platform fee carried by Eskom.",
        created_by: ctx.userId,
      })
      .select()
      .single();
    log("3 fee rule", error ?? fee);
  }

  /* ---- 4. Bank verification for the students receiving cash allowances ---- */
  await verifyBank(students[0].id, "T M Mogale", "3391", "Capitec");
  await verifyBank(students[1].id, "L Ntamo", "7742", "FNB");
  await verifyBank(students[3].id, "N Tsholo", "5510", "Capitec");
  log("4 bank accounts verified", students.map((s) => s.name));

  /* ---- 5. Monthly batch for Eduvos ---- */
  const opened = await batches.openMonthlyBatch(ctx, { universityId: EDUVOS, periodMonth: PERIOD, funderId: ESKOM });
  const batchId = opened.id;
  await db.from("pay_batches").update({ programme_code: CODE }).eq("id", batchId);
  log("5a batch opened", opened);

  const base = {
    funderCode: "ESKOM",
    universityCode: "EDUVOS",
    programmeCode: CODE,
    startDate: "2026-09-01",
    academicTerm: "2026 Semester 2",
    recurring: true,
  };

  const upload = await batches.uploadBatchRows(ctx, {
    batchId,
    rows: [
      {
        ...base,
        sourceRow: 1,
        recordAction: "add",
        fullName: students[0].name,
        studentNumber: students[0].no,
        email: students[0].email,
        mobileNumber: students[0].phone,
        category: "living",
        amount: 1750,
        studentBankStatus: "verified",
        sponsorReference: `ESKOM/2026/${students[0].no}/LIV`,
        paymentPurpose: "Eskom living allowance September 2026",
      },
      {
        ...base,
        sourceRow: 2,
        recordAction: "add",
        fullName: students[1].name,
        studentNumber: students[1].no,
        email: students[1].email,
        mobileNumber: students[1].phone,
        category: "books",
        amount: 2400,
        studentBankStatus: "verified",
        sponsorReference: `ESKOM/2026/${students[1].no}/BKS`,
        paymentPurpose: "Eskom book allowance September 2026",
      },
      {
        ...base,
        sourceRow: 3,
        recordAction: "add",
        fullName: students[2].name,
        studentNumber: students[2].no,
        email: students[2].email,
        mobileNumber: students[2].phone,
        category: "accommodation",
        amount: 4200,
        beneficiaryName: "Eduvos Student Residence",
        beneficiaryCode: "EDU-RES-01",
        studentBankStatus: "not_applicable",
        sponsorReference: `ESKOM/2026/${students[2].no}/ACC`,
        paymentPurpose: "Eskom accommodation September 2026",
      },
      {
        ...base,
        sourceRow: 4,
        recordAction: "add",
        fullName: students[3].name,
        studentNumber: students[3].no,
        email: students[3].email,
        mobileNumber: students[3].phone,
        category: "transport",
        amount: 1200,
        studentBankStatus: "verified",
        sponsorReference: `ESKOM/2026/${students[3].no}/TRN`,
        paymentPurpose: "Eskom transport allowance September 2026 (non-resident)",
      },
    ],
  });
  log("5b rows uploaded", upload);

  log("5c submitted for approval", await batches.submitBatchForApproval(ctx, batchId));
  log(
    "5d approved by second approver",
    await batches.decideBatch(ctx2, { batchId, decision: "approve", reason: "Register verified against Eduvos enrolment." }),
  );
  log("5e pre-load check", await batches.checkBatchLoadReadiness(ctx, batchId));
  log("5f loaded into student accounts", await batches.loadApprovedBatch(ctx, batchId));
  log("5g payments generated", await payments.generatePayoutsForBatch(ctx, batchId));

  /* ---- 6. Move payments through the release journey ---- */
  const { data: payouts } = await db
    .from("pay_student_payouts")
    .select("id, category, gross_amount, fee_amount, net_amount, status, bank_status")
    .eq("batch_id", batchId);
  log("6a payments raised", payouts);

  const byCat = (c: string) => (payouts ?? []).find((p: any) => p.category === c);

  const living = byCat("living");
  if (living) {
    await payments.reservePayout(ctx, living.id);
    await payments.releasePayout(ctx2, { payoutId: living.id, reference: "GLPAY-REL-202609-EDU-001" });
    log("6b living allowance settled", await payments.settlePayout(ctx, { payoutId: living.id, reference: "BANK-CONF-202609-EDU-001" }));
  }

  const books = byCat("books");
  if (books) {
    await payments.reservePayout(ctx, books.id);
    log("6c book allowance released, awaiting bank confirmation", await payments.releasePayout(ctx2, { payoutId: books.id, reference: "GLPAY-REL-202609-EDU-002" }));
  }

  const transport = byCat("transport");
  if (transport) log("6d transport allowance reserved against escrow", await payments.reservePayout(ctx, transport.id));

  log("7 escrow balances", await escrow.accountBalances(db, accountId!));
  log(
    "8 funder statement",
    await payments.loadStatements(ctx, { view: "funder", funderId: ESKOM, periodMonth: PERIOD } as any),
  );
}

main().catch((e) => {
  console.error("SEED FAILED:", e?.message ?? e);
  process.exit(1);
});
