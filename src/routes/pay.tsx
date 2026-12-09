import { PillarCrossLinks } from "@/components/pillar-cross-links";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowRight, FileBarChart, Fingerprint, GraduationCap, Lock, Send, ShieldCheck, Store, Wallet } from "lucide-react";

export const Route = createFileRoute("/pay")({
  head: () => ({ meta: [{ title: "Grow-Link Pay — Secure student funding" }] }),
  component: PayPage,
});

const features = [
  { icon: Wallet, code: "01", title: "Student Wallet", body: "Category allowances, QR payments, a virtual card, transaction history and digital receipts." },
  { icon: FileBarChart, code: "02", title: "Bursary Dashboard", body: "Set category rules, prevent misuse and generate clear compliance reports." },
  { icon: Store, code: "03", title: "Merchant Portal", body: "Invoice students, verify authorization and track settlement." },
  { icon: Send, code: "04", title: "Parent Portal", body: "Send funds, track category spending and support students in emergencies." },
  { icon: GraduationCap, code: "05", title: "University Portal", body: "Approve disbursements, monitor spend and reconcile institutional accounts." },
];

function PayPage() {
  return (
    <div className="gl-editorial gl-editorial-pay">
      <section className="gl-editorial-hero gl-editorial-hero-pay">
        <div className="gl-editorial-hero-grid">
          <div className="gl-editorial-hero-copy">
            <p className="gl-editorial-kicker">[ GL_02 / GROW-LINK PAY ]</p>
            <h1>Fund a future.<br /><span>Track every rand.</span></h1>
            <p className="gl-editorial-lede">Controlled, transparent financial infrastructure for tuition, accommodation, bursaries and student living.</p>
            <div className="gl-editorial-actions">
              <Button asChild size="lg" className="gl-editorial-primary"><Link to="/auth" search={{ mode: "signup" as const }}>Get started <ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="outline" className="gl-editorial-outline"><Link to="/funders">For funders</Link></Button>
            </div>
          </div>
          <div className="gl-editorial-hero-index"><span>ALLOCATE</span><span>AUTHORISE</span><span>DISBURSE</span><span>RECONCILE</span></div>
        </div>
      </section>
      <section className="gl-editorial-section">
        <div className="gl-editorial-heading"><p>[ SECURE FUNDING ]</p><h2>Money with purpose.<br />Every step visible.</h2></div>
        <div className="gl-editorial-card-grid gl-editorial-card-grid-5">
          {features.map((f) => <article className="gl-editorial-feature" key={f.title}><div className="gl-editorial-feature-top"><span>{f.code}</span><f.icon /></div><h3>{f.title}</h3><p>{f.body}</p></article>)}
        </div>
      </section>
      <section className="gl-editorial-section gl-editorial-security">
        <div className="gl-editorial-heading"><p>[ SECURITY BY DESIGN ]</p><h2>Protected at<br />every layer.</h2></div>
        <div className="gl-editorial-security-grid">
          {([
            ["01", "Identity", "Biometric and multi-factor authentication", Fingerprint],
            ["02", "Control", "Category rules and verified merchant networks", Lock],
            ["03", "Visibility", "Real-time monitoring and a complete audit trail", ShieldCheck],
          ] as const).map(([code, title, body, Icon]) => (
            <article key={title}><span>{code}</span><Icon /><h3>{title}</h3><p>{body}</p></article>
          ))}
        </div>
      </section>
      <PillarCrossLinks current="pay" />
    </div>
  );
}
