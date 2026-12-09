import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { ArrowRight, Check } from "lucide-react";

export const Route = createFileRoute("/funders")({
  head: () => ({ meta: [{ title: "For funders — Grow-Link" }, { name: "description", content: "Bulk-fund receipt and traceable per-student disbursement." }] }),
  component: Funders,
});

const points = [
  "Bulk fund receipt with reference-level tracking",
  "Per-student bursary allocation across four categories",
  "Accommodation, transport, books and living allowance rules",
  "Ledger and reconciliation reports at institution level",
  "Every disbursement traceable back to the source funder",
  "Aligned with bursary funder reporting requirements",
];

function Funders() {
  return (
    <SiteLayout>
      <div className="gl-editorial">
        <section className="gl-editorial-hero gl-editorial-hero-pay">
          <div className="gl-editorial-hero-grid">
            <div className="gl-editorial-hero-copy">
              <p className="gl-editorial-kicker">[ FOR FUNDERS ]</p>
              <h1>Fund students.<br /><span>Trace every rand.</span></h1>
              <p className="gl-editorial-lede">A clear line of sight from bulk deposit through per-student disbursement to reconciled institutional accounts.</p>
              <div className="gl-editorial-actions"><Button asChild size="lg" className="gl-editorial-primary"><Link to="/contact">Partner with Grow-Link <ArrowRight /></Link></Button></div>
            </div>
            <div className="gl-editorial-hero-index"><span>RECEIVE</span><span>ALLOCATE</span><span>DISBURSE</span><span>RECONCILE</span></div>
          </div>
        </section>
        <section className="gl-editorial-section">
          <div className="gl-editorial-heading"><p>[ FUNDER CONTROL ]</p><h2>Clarity in.<br />Accountability out.</h2></div>
          <div className="gl-editorial-card-grid gl-editorial-card-grid-3">
            {points.map((point, i) => (
              <article className="gl-editorial-feature" key={point}><div className="gl-editorial-feature-top"><span>{String(i + 1).padStart(2, "0")}</span><Check /></div><h3>{point}</h3></article>
            ))}
          </div>
        </section>
      </div>
    </SiteLayout>
  );
}
