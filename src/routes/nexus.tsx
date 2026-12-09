import { PillarCrossLinks } from "@/components/pillar-cross-links";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowRight, Bell, Brain, Briefcase, Compass, Linkedin } from "lucide-react";
import { CAREER_FIELDS, CAREER_FIELD_GROUPS } from "@/lib/nexus-fields";

export const Route = createFileRoute("/nexus")({
  head: () => ({
    meta: [{ title: "Grow-Link Nexus — Bursaries, internships, learnerships & jobs" }],
  }),
  component: NexusPage,
});

const items = [
  { icon: Compass, code: "01", title: "Opportunity hub", body: "Bursaries, internships, learnerships, graduate programmes, jobs and entrepreneurship calls." },
  { icon: Brain, code: "02", title: "Smart matching & coach", body: "Personalised match scores, eligibility explainers, CV review and interview preparation." },
  { icon: Bell, code: "03", title: "Smart notifications", body: "Email, SMS and WhatsApp alerts for high-match opportunities and closing dates." },
  { icon: Briefcase, code: "04", title: "Employer portal", body: "Post roles and track views, clicks, impressions and applications." },
  { icon: Linkedin, code: "05", title: "LinkedIn builder", body: "Build a headline, About section and skills profile from your own details." },
];

function NexusPage() {
  return (
    <div className="gl-editorial gl-editorial-nexus">
      <section className="gl-editorial-hero gl-editorial-hero-nexus">
        <div className="gl-editorial-hero-grid">
          <div className="gl-editorial-hero-copy">
            <p className="gl-editorial-kicker">[ GL_03 / NEXUS NETWORK ]</p>
            <h1>Where your<br /><span>future begins.</span></h1>
            <p className="gl-editorial-lede">Find bursaries, internships, graduate programmes, mentors and employment opportunities matched to your field and ambition.</p>
            <div className="gl-editorial-actions">
              <Button asChild size="lg" className="gl-editorial-primary"><Link to="/portal/nexus">Open Nexus <ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="outline" className="gl-editorial-outline"><Link to="/opportunities" search={{ page: 1, per: 10, q: "", type: "all" }}>Browse opportunities</Link></Button>
            </div>
          </div>
          <div className="gl-editorial-hero-index"><span>DISCOVER</span><span>MATCH</span><span>PREPARE</span><span>CONNECT</span></div>
        </div>
      </section>
      <section className="gl-editorial-section">
        <div className="gl-editorial-heading"><p>[ OPPORTUNITY SYSTEM ]</p><h2>Your next move,<br />within reach.</h2></div>
        <div className="gl-editorial-card-grid gl-editorial-card-grid-5">
          {items.map((m) => <article className="gl-editorial-feature" key={m.title}><div className="gl-editorial-feature-top"><span>{m.code}</span><m.icon /></div><h3>{m.title}</h3><p>{m.body}</p></article>)}
        </div>
      </section>
      <section className="gl-editorial-section gl-editorial-fields">
        <div className="gl-editorial-heading"><p>[ EVERY FIELD, EVERY PATH ]</p><h2>Ambition has<br />no single shape.</h2></div>
        <div className="gl-editorial-field-grid">
          {CAREER_FIELD_GROUPS.map((group) => (
            <article key={group} className="gl-editorial-field-group"><h3>{group}</h3><div>{CAREER_FIELDS.filter((f) => f.group === group).map((f) => <Link key={f.id} to="/opportunities" search={{ page: 1, per: 10, q: "", type: "all", field: f.id }}>{f.label}</Link>)}</div></article>
          ))}
        </div>
      </section>
      <PillarCrossLinks current="nexus" />
    </div>
  );
}
