/**
 * Operational walkthrough of Grow-Link Pay:
 *  A. NSFAS funder onboarding — programme escrow account, verification, deposit.
 *  B. A university monthly batch — upload, validate, approve, load, release.
 * Run with: bun scripts/pay-walkthrough.ts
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

const UNIVEN = "7655fe98-b390-45a3-8d97-213fa5531cc3";
const NSFAS = "1d63ae6e-838d-4599-92a5-4921678b4eab";
const PERIOD = "2026-09-01";
const CODE = "NSFAS-2026-UNIVEN";

const log = (step: string, detail: unknown) =>
  console.log(`\n== ${step}\n${JSON.stringify(detail, null, 2)}`);

async function main() {
  /* ---------------- A. Funder onboarding ---------------- */
  const saved = await escrow.saveProgrammeAccount(ctx, {
    name: "NSFAS Bursary Programme 2026 — University of Venda",
    purpose: "NSFAS accommodation, living allowance and tuition funding for 2026.",
    funderId: NSFAS,
    universityId: UNIVEN,
    programmeCode: CODE,
    academicYear: "2026",
    bankName: "Standard Bank",
    accountHolder: "NSFAS Bursary Trust",
    accountNumberLast4: "4471",
    branchCode: "051001",
    currency: "ZAR",
    openingBalance: 0,
  } as any);
  log("A1 escrow account created (draft)", saved);

  const accountId = saved.id;
  log("A2 submitted for verification", await escrow.submitProgrammeAccount(ctx, accountId));
  log(
    "A3 activated by finance",
    await escrow.decideProgrammeAccount(ctx, {
      accountId,
      decision: "activate",
      notes: "Bank letter and mandate verified against the NSFAS trust account.",
    }),
  );
  log(
    "A4 first deposit received",
    await escrow.depositToEscrow(ctx, {
      accountId,
      amount: 1500000,
      reference: "NSFAS-DEP-2026-09",
      description: "September 2026 programme funding",
    }),
  );

  /* ---------------- B. University monthly batch ---------------- */
  const opened = await batches.openMonthlyBatch(ctx, {
    universityId: UNIVEN,
    periodMonth: PERIOD,
    funderId: NSFAS,
  });
  log("B1 monthly batch opened", opened);
  const batchId = opened.id;
  await db.from("pay_batches").update({ programme_code: CODE }).eq("id", batchId);

  const base = {
    funderCode: "NSFAS",
    universityCode: "UNIVEN",
    programmeCode: CODE,
    startDate: "2026-09-01",
    academicTerm: "2026 Semester 2",
    recurring: true,
  };

  const upload1 = await batches.uploadBatchRows(ctx, {
    batchId,
    rows: [
      {
        ...base,
        sourceRow: 1,
        recordAction: "add",
        fullName: "Avhashoni Matak",
        studentNumber: "750829",
        email: "avhashoni29@gmail.com",
        mobileNumber: "0829626409",
        category: "living",
        amount: 1650,
        studentBankStatus: "verified",
        sponsorReference: "NSFAS/2026/750829/LIV",
        paymentPurpose: "NSFAS living allowance September 2026",
      },
      {
        ...base,
        sourceRow: 2,
        recordAction: "add",
        fullName: "Makhura Kgothatso Junior",
        studentNumber: "22017475",
        email: "Kgothatsoj181@gmail.com",
        mobileNumber: "0723477538",
        category: "accommodation",
        amount: 3800,
        beneficiaryName: "Lwendo Student Living",
        beneficiaryCode: "LWENDO-153",
        studentBankStatus: "not_applicable",
        sponsorReference: "NSFAS/2026/22017475/ACC",
        paymentPurpose: "NSFAS accommodation September 2026",
      },
      {
        // Deliberately incomplete line: no amount, no sponsor reference.
        ...base,
        sourceRow: 3,
        recordAction: "add",
        fullName: "Tshomi Blessings Makinta",
        studentNumber: "24017402",
        email: "24017402@mvula.univen.ac.za",
        category: "tuition",
        amount: "",
        sponsorReference: "",
        paymentPurpose: "",
      },
    ],
  });
  log("B2 first upload (validation catches the bad line)", upload1);

  const upload2 = await batches.uploadBatchRows(ctx, {
    batchId,
    rows: [
      {
        ...base,
        sourceRow: 3,
        recordAction: "add",
        fullName: "Tshomi Blessings Makinta",
        studentNumber: "24017402",
        email: "24017402@mvula.univen.ac.za",
        mobileNumber: "0824834775",
        category: "tuition",
        amount: 12500,
        approvedAmount: 12500,
        invoiceReference: "UNIVEN-FEE-24017402",
        beneficiaryName: "University of Venda",
        beneficiaryCode: "UNIVEN",
        funderApprovalRequired: true,
        funderApprovalStatus: "approved",
        studentBankStatus: "not_applicable",
        sponsorReference: "NSFAS/2026/24017402/TUI",
        paymentPurpose: "NSFAS tuition September 2026",
      },
    ],
  });
  log("B3 corrected line re-uploaded", upload2);

  log("B4 submitted for university approval", await batches.submitBatchForApproval(ctx, batchId));
  log(
    "B5 university approver decision",
    await batches.decideBatch(ctx, { batchId, decision: "approve", reason: "Register verified against enrolment." }),
  );
  log("B6 pre-load category check", await batches.checkBatchLoadReadiness(ctx, batchId));
  log("B7 loaded into student accounts", await batches.loadApprovedBatch(ctx, batchId));
  log("B8 payments generated from the batch", await payments.generatePayoutsForBatch(ctx, batchId));

  const { data: payouts } = await db
    .from("pay_student_payouts")
    .select("id, category, gross_amount, fee_amount, fee_payer, net_amount, status, bank_status, escrow_account_id")
    .eq("batch_id", batchId);
  log("B9 payments awaiting release", payouts);

  const living = (payouts ?? []).find((p: any) => p.category === "living");
  if (living) {
    log("B10 reserved against escrow", await payments.reservePayout(ctx, living.id));
    log(
      "B11 released to the bank",
      await payments.releasePayout(ctx, { payoutId: living.id, reference: "GLPAY-REL-202609-0001" }),
    );
    log(
      "B12 settled on the bank statement",
      await payments.settlePayout(ctx, { payoutId: living.id, reference: "BANK-CONF-202609-0001" }),
    );
  }

  log(
    "B13 funder statement",
    await payments.loadStatements(ctx, { view: "funder", funderId: NSFAS, periodMonth: PERIOD } as any),
  );
  log("B14 escrow balances", await escrow.accountBalances(db, accountId));
}

main().catch((e) => {
  console.error("WALK FAILED:", e?.message ?? e);
  process.exit(1);
});
