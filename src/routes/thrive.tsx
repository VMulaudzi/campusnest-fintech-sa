import { PillarCrossLinks } from "@/components/pillar-cross-links";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowRight, BookOpen, ClipboardList, HeartPulse, MonitorSmartphone, Users } from "lucide-react";

export const Route = createFileRoute("/thrive")({
  head: () => ({ meta: [{ title: "Grow-Link Thrive — Student success, retention & graduation" }] }),
  component: ThrivePage,
});

const pillars = [
  { icon: BookOpen, code: "01", title: "Academic success", body: "Reviews, early at-risk identification, recovery plans and tutor referrals." },
  { icon: Users, code: "02", title: "Student success visits", body: "Campus or accommodation visits, welfare assessments and sponsor updates." },
  { icon: ClipboardList, code: "03", title: "Case management", body: "A dedicated advisor, success plan and follow-ups for at-risk students." },
  { icon: HeartPulse, code: "04", title: "Wellness support", body: "Mental health referrals, stress workshops, financial literacy and life skills." },
  { icon: MonitorSmartphone, code: "05", title: "Digital monitoring", body: "Progress dashboards, risk alerts, check-ins and intervention history." },
];

const cycle = [
  ["Q1", "Onboarding, baseline assessment and academic planning"],
  ["Q2", "Academic review, campus visit and intervention plans"],
  ["Q3", "Mid-year review, wellness assessment and career readiness"],
  ["Q4", "Exam support, graduation planning and sponsor reporting"],
];

function ThrivePage() {
  return (
    <div className="gl-editorial gl-editorial-thrive">
      <section className="gl-editorial-hero gl-editorial-hero-thrive">
        <div className="gl-editorial-hero-grid">
          <div className="gl-editorial-hero-copy">
            <p className="gl-editorial-kicker">[ GL_04 / SUCCESS THRIVE ]</p>
            <h1>Support to<br /><span>thrive and lead.</span></h1>
            <p className="gl-editorial-lede">Academic, financial, personal and wellbeing support surrounds every student — from first orientation to graduation.</p>
            <div className="gl-editorial-actions">
              <Button asChild size="lg" className="gl-editorial-primary"><Link to="/auth" search={{ mode: "signup" as const }}>Get started <ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="outline" className="gl-editorial-outline"><Link to="/contact">Talk to our team</Link></Button>
            </div>
          </div>
          <div className="gl-editorial-hero-index"><span>ASSESS</span><span>SUPPORT</span><span>INTERVENE</span><span>GRADUATE</span></div>
        </div>
      </section>
      <section className="gl-editorial-section">
        <div className="gl-editorial-heading"><p>[ PROGRAMME PILLARS ]</p><h2>Success measured<br />by the whole student.</h2></div>
        <div className="gl-editorial-card-grid gl-editorial-card-grid-5">
          {pillars.map((p) => <article className="gl-editorial-feature" key={p.title}><div className="gl-editorial-feature-top"><span>{p.code}</span><p.icon /></div><h3>{p.title}</h3><p>{p.body}</p></article>)}
        </div>
      </section>
      <section className="gl-editorial-section gl-editorial-cycle">
        <div className="gl-editorial-heading"><p>[ QUARTERLY CYCLE ]</p><h2>Four checkpoints.<br />One clear journey.</h2></div>
        <div className="gl-editorial-cycle-grid">
          {cycle.map(([q, body]) => <article key={q}><span>{q}</span><p>{body}</p></article>)}
        </div>
      </section>
      <PillarCrossLinks current="thrive" />
    </div>
  );
}
