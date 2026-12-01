/**
 * Grow-Link Pay — admin onboarding checklist.
 *
 * Counts the real records behind each set-up step so the portal can show what
 * is already done and what to complete next.
 */
type Ctx = { supabase: any; userId: string };

export type PayOnboardingStep = {
  key: string;
  title: string;
  description: string;
  to: string;
  count: number;
  done: boolean;
};

async function countRows(db: any, table: string, apply?: (q: any) => any) {
  let q = db.from(table).select("id", { count: "exact", head: true });
  if (apply) q = apply(q);
  const { count, error } = await q;
  if (error) return 0;
  return count ?? 0;
}

export async function getPayOnboarding(ctx: Ctx) {
  const db = ctx.supabase;

  const [funders, rules, escrow, fees, batches, loaded, banks, payouts] = await Promise.all([
    countRows(db, "funders"),
    countRows(db, "funder_allowance_rules"),
    countRows(db, "pay_escrow_accounts"),
    countRows(db, "pay_fee_rules"),
    countRows(db, "pay_batches"),
    countRows(db, "pay_batch_items", (q: any) => q.eq("status", "loaded")),
    countRows(db, "pay_student_bank_accounts", (q: any) => q.eq("status", "verified")),
    countRows(db, "pay_student_payouts"),
  ]);

  const steps: PayOnboardingStep[] = [
    {
      key: "funders",
      title: "Add your funders",
      description: "Capture each bursary or funder that pays students through Grow-Link Pay.",
      to: "/admin/funders",
      count: funders,
      done: funders > 0,
    },
    {
      key: "allowances",
      title: "Set funder allowances",
      description: "Decide what each funder pays per category, then lock it so amounts cannot drift.",
      to: "/admin/pay-funding",
      count: rules,
      done: rules > 0,
    },
    {
      key: "escrow",
      title: "Open a programme escrow account",
      description: "Create the account that holds the funder's money for the academic year.",
      to: "/admin/escrow-programmes",
      count: escrow,
      done: escrow > 0,
    },
    {
      key: "fees",
      title: "Set your fee rules",
      description: "Choose who pays the service fee and at what rate before money moves.",
      to: "/admin/pay-fees",
      count: fees,
      done: fees > 0,
    },
    {
      key: "batch",
      title: "Upload a monthly funding batch",
      description: "Load the university's register for the month and fix any flagged lines.",
      to: "/admin/pay-batches",
      count: batches,
      done: batches > 0,
    },
    {
      key: "loaded",
      title: "Approve and load funding",
      description: "Approve the batch, run the pre-load check, then load it into student accounts.",
      to: "/admin/pay-batches",
      count: loaded,
      done: loaded > 0,
    },
    {
      key: "banks",
      title: "Verify student bank details",
      description: "Cash allowances can only be released to a verified account.",
      to: "/admin/pay-payments",
      count: banks,
      done: banks > 0,
    },
    {
      key: "release",
      title: "Release your first payment",
      description: "Reserve against escrow, get the second approval and release the payment.",
      to: "/admin/pay-payments",
      count: payouts,
      done: payouts > 0,
    },
  ];

  const next = steps.find((s) => !s.done) ?? null;
  return { steps, completed: steps.filter((s) => s.done).length, total: steps.length, next };
}
