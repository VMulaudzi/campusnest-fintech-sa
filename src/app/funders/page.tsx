import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { SiteLayout } from "@/components/shared/site-layout";
import { Button } from "@/components/ui/button";

// Next.js copy of src/routes/funders.tsx (it has a router link, so it is not shared).
// Delete the legacy route when the Next.js app takes over.
export const metadata: Metadata = {
  title: "For funders — Grow-Link",
  description: "How bursary funders use Grow-Link to disburse to students with full traceability.",
  openGraph: {
    title: "Grow-Link for funders",
    description: "Bulk-fund receipt, per-student allocation, and category-level disbursement with an audit trail.",
  },
};
const points = [
  "Bulk fund receipt with reference-level tracking",
  "Per-student bursary allocation across four categories",
  "Category limits: accommodation, transport, books, living allowance",
  "Full ledger + reconciliation reports at institution level",
  "Every disbursement traceable back to the source funder",
  "Aligned with bursary funder reporting requirements",
];

export default function FundersPage() {
  return (
    <SiteLayout>
      <section className="bg-hero text-primary-foreground">
        <div className="mx-auto max-w-5xl px-4 py-20 sm:px-6">
          <p className="text-xs uppercase tracking-wider text-primary-foreground/70">For funders</p>
          <h1 className="mt-3 font-serif text-4xl font-semibold sm:text-5xl">
            Fund students. Trace every rand.
          </h1>
          <p className="mt-4 max-w-2xl text-primary-foreground/80">
            Grow-Link gives bursary funders a clear line of sight from bulk
            deposit through per-student disbursement to reconciled institutional accounts.
          </p>
        </div>
      </section>
      <section className="mx-auto grid max-w-5xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-2">
        <div>
          <h2 className="font-serif text-2xl font-semibold">What you get</h2>
          <ul className="mt-6 space-y-3">
            {points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-sm">
                <span className="mt-0.5 grid h-5 w-5 place-items-center rounded-full bg-gold text-gold-foreground"><Check className="h-3 w-3" /></span>
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Disbursement categories</p>
          <div className="mt-4 space-y-3 text-sm">
            {["Accommodation", "Transport", "Books", "Living allowance"].map((k) => (
              <div key={k} className="flex items-center justify-between border-b border-border pb-2 last:border-none">
                <span className="text-muted-foreground">{k}</span>
                <span className="font-medium">Set by funder</span>
              </div>
            ))}
            <div className="mt-3 flex items-center justify-between rounded-md bg-primary/8 px-3 py-2 text-primary">
              <span className="text-sm font-semibold">Monthly total</span>
              <span className="text-sm font-medium">Per your bursary rules</span>
            </div>
          </div>
          <Button asChild className="mt-6 w-full"><Link href="/contact">Partner with Grow-Link</Link></Button>
        </div>
      </section>
    </SiteLayout>
  );
}
