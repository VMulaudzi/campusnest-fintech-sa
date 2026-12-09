import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { ArrowRight, Briefcase, GraduationCap, Home, Wallet } from "lucide-react";

export const Route = createFileRoute("/solutions")({
  head: () => ({ meta: [{ title: "G-Solutions — Grow-Link" }] }),
  component: Solutions,
});

const solutions = [
  { icon: Home, code: "01", title: "Grow-Link Student Living", body: "Accredited accommodation, room allocation, maintenance and property operations.", to: "/living" as const },
  { icon: Wallet, code: "02", title: "Grow-Link Pay", body: "Controlled wallets, bursaries, funder oversight and auditable payments.", to: "/pay" as const },
  { icon: Briefcase, code: "03", title: "Grow-Link Nexus", body: "Opportunities, career matching, mentors and employer connections.", to: "/nexus" as const },
  { icon: GraduationCap, code: "04", title: "Grow-Link Thrive", body: "Academic support, welfare, interventions and student success reporting.", to: "/thrive" as const },
];

function Solutions() {
  return (
    <SiteLayout>
      <div className="gl-editorial">
        <section className="gl-editorial-hero gl-editorial-hero-live">
          <div className="gl-editorial-hero-grid">
            <div className="gl-editorial-hero-copy">
              <p className="gl-editorial-kicker">[ G-SOLUTIONS ]</p>
              <h1>Four services.<br /><span>One ecosystem.</span></h1>
              <p className="gl-editorial-lede">Living, funding, career growth and student success connect in one platform — and become stronger when used together.</p>
            </div>
            <div className="gl-editorial-hero-index"><span>LIVING</span><span>PAYING</span><span>WORKING</span><span>THRIVING</span></div>
          </div>
        </section>
        <section className="gl-editorial-section">
          <div className="gl-editorial-heading"><p>[ THE ECOSYSTEM ]</p><h2>Stand alone.<br />Better together.</h2></div>
          <div className="gl-editorial-card-grid gl-editorial-card-grid-4">
            {solutions.map((s) => (
              <Link key={s.title} to={s.to} className="gl-editorial-feature" style={{ textDecoration: "none", color: "inherit" }}>
                <div className="gl-editorial-feature-top"><span>{s.code}</span><s.icon /></div>
                <h3>{s.title}</h3><p>{s.body}</p>
                <span className="gl-editorial-text-link">Explore <ArrowRight /></span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </SiteLayout>
  );
}
