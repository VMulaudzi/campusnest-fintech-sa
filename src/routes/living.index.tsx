import { PillarCrossLinks } from "@/components/pillar-cross-links";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowRight, Building2, ClipboardCheck, GraduationCap, ReceiptText, Search, ShieldCheck, Wrench } from "lucide-react";
import { trackApplyClick } from "@/lib/apply-tracking";

export const Route = createFileRoute("/living/")({
  head: () => ({
    meta: [
      { title: "Grow-Link Student Living — Managed student accommodation" },
      { name: "description", content: "Safe, accredited, professionally managed student accommodation." },
    ],
  }),
  component: LivingHome,
});

const managed = [
  { icon: ShieldCheck, code: "01", title: "Accreditation", body: "Scorecard-based inspections, remediation plans and star ratings per residence." },
  { icon: ClipboardCheck, code: "02", title: "Intake & exit", body: "Bed-level asset verification with photo evidence and student acknowledgement." },
  { icon: ReceiptText, code: "03", title: "Rental management", body: "Monthly invoices per allocation, payment status and statements." },
  { icon: Wrench, code: "04", title: "Maintenance", body: "Student, house-rep and staff reporting routed to the right service provider." },
];

function LivingHome() {
  return (
    <div className="gl-editorial">
      <section className="gl-editorial-hero gl-editorial-hero-live">
        <div className="gl-editorial-hero-grid">
          <div className="gl-editorial-hero-copy">
            <p className="gl-editorial-kicker">[ GL_01 / STUDENT LIVING ]</p>
            <h1>A place to live.<br /><span>A place to succeed.</span></h1>
            <p className="gl-editorial-lede">Find safe, accredited and professionally managed accommodation — then stay connected to housing, maintenance, rent and support from one secure place.</p>
            <div className="gl-editorial-actions">
              <Button asChild size="lg" className="gl-editorial-primary">
                <Link to="/portal/housing/apply" search={{ accommodation: undefined }} onClick={() => trackApplyClick("living_home_hero")}>Apply for accommodation <ArrowRight /></Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="gl-editorial-outline">
                <Link to="/living/residences">Browse residences</Link>
              </Button>
            </div>
          </div>
          <div className="gl-editorial-hero-index">
            <span>SAFE</span><span>CERTIFIED</span><span>MANAGED</span><span>CONNECTED</span>
          </div>
        </div>
      </section>

      <section className="gl-editorial-section">
        <div className="gl-editorial-heading">
          <p>[ WHAT MANAGED MEANS ]</p>
          <h2>Every detail,<br />professionally handled.</h2>
        </div>
        <div className="gl-editorial-card-grid gl-editorial-card-grid-4">
          {managed.map((m) => (
            <article className="gl-editorial-feature" key={m.title}>
              <div className="gl-editorial-feature-top"><span>{m.code}</span><m.icon /></div>
              <h3>{m.title}</h3>
              <p>{m.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="gl-editorial-section gl-editorial-audience">
        <div className="gl-editorial-heading">
          <p>[ BUILT AROUND YOU ]</p>
          <h2>One residence system.<br />Three perspectives.</h2>
        </div>
        <div className="gl-editorial-card-grid gl-editorial-card-grid-3">
          <article className="gl-editorial-feature"><div className="gl-editorial-feature-top"><span>STUDENTS</span><GraduationCap /></div><h3>Settle in and succeed</h3><p>Apply for a managed room or search accommodation around your campus.</p><Link to="/living/find" className="gl-editorial-text-link">Find accommodation <ArrowRight /></Link></article>
          <article className="gl-editorial-feature"><div className="gl-editorial-feature-top"><span>PROVIDERS</span><Building2 /></div><h3>Put your property in expert hands</h3><p>Accreditation readiness, intake, rent invoicing and maintenance coordination.</p><Link to="/living/list-your-property" className="gl-editorial-text-link">List your property <ArrowRight /></Link></article>
          <article className="gl-editorial-feature"><div className="gl-editorial-feature-top"><span>UNIVERSITIES</span><Search /></div><h3>Place students with confidence</h3><p>Verified accommodation, room-level data and funding integrations.</p><Link to="/living/partners" className="gl-editorial-text-link">Partner with us <ArrowRight /></Link></article>
        </div>
      </section>
      <PillarCrossLinks current="living" />
    </div>
  );
}
