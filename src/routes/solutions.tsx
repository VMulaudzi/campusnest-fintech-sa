import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { EcosystemDiagram } from "@/components/ecosystem-diagram";
import { Home, Wallet, Briefcase, GraduationCap, CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/solutions")({
  head: () => ({
    meta: [
      { title: "G-Solutions — Grow-Link" },
      {
        name: "description",
        content:
          "G-Link Student Living, Grow-Link Pay and G-Career Link — a connected ecosystem across living, financing and career growth.",
      },
      { property: "og:title", content: "G-Solutions — Grow-Link" },
      {
        property: "og:description",
        content:
          "Connected solutions across the three pillars of student life: living, payments & funding, and career growth.",
      },
    ],
  }),
  component: Solutions,
});

const solutions = [
  {
    icon: Home,
    title: "Grow-Link Student Living",
    tagline: "A place to live. A place to succeed.",
    body: "Professionally managed student accommodation, connecting students with accredited residences while enabling seamless property management, maintenance, compliance, and communication between students, landlords, universities, and funders.",
    bullets: [],
    tone: "bg-accent/15 text-accent-ink ring-success-soft",
  },
  {
    icon: Wallet,
    title: "Grow-Link Pay",
    tagline: "Making education more accessible.",
    body: "A unified payment and funding platform that ensures bursary, sponsorship, parent and employer money reaches its intended purpose through controlled wallets, verified merchants and auditable workflows.",
    bullets: [
      "Multi-wallet allowances — tuition, accommodation, books, living allowance and emergency funds.",
      "QR and virtual-card payments at a verified merchant network.",
      "Bursary dashboards for funders and universities with real-time utilization and compliance.",
      "Parent and employer portals for instant transfers, tracking and emergency support.",
      "Escrow-backed disbursements, end-to-end encryption and full audit trails.",
    ],
    tone: "bg-primary/10 text-primary ring-primary/20",
  },
  {
    icon: Briefcase,
    title: "Grow-Link Nexus",
    tagline: "Where your future begins.",
    body: "The career and opportunity platform that connects students with internships, graduate programmes, mentors, entrepreneurship, and employment opportunities — bridging the gap between university and the world of work.",
    bullets: [
      "Opportunity access — bursaries, internships, learnerships, graduate programmes and jobs.",
      "Skills development and study support.",
      "Entrepreneurial support.",
      "Career intelligence and personalised pathways.",
    ],
    tone: "bg-info-soft text-info ring-info-soft",
  },
  {
    icon: GraduationCap,
    title: "Grow-Link Thrive",
    tagline: "Supporting your success every day.",
    body: "The student success platform that provides academic, personal, financial, and wellbeing support — helping students stay engaged, overcome challenges, and graduate with confidence.",
    bullets: [
      "Academic success — reviews, early risk identification and recovery plans.",
      "Quarterly student success visits, on campus and online.",
      "Case management with a dedicated Student Success Advisor.",
      "Wellness, financial literacy and life-skills support.",
      "Digital monitoring, risk alerts and sponsor reporting.",
    ],
    tone: "bg-accent/15 text-accent-ink ring-success-soft",
  },
];

function Solutions() {
  return (
    <SiteLayout>
      <section className="bg-hero text-primary-foreground">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-6 px-4 py-20 text-center sm:px-6">
          <img src="/grow-link-logo.png" alt="Grow-Link" className="h-24 w-auto sm:h-32" />
          <p className="text-xs uppercase tracking-wider text-primary-foreground/70">G-Solutions</p>
          <h1 className="font-serif text-4xl font-semibold sm:text-5xl">
            A connected ecosystem for young people.
          </h1>
          <p className="max-w-2xl text-primary-foreground/80">
            Grow-Link Solutions is a connected ecosystem designed to support young people across
            every stage of student life:{" "}
            <strong>living, payments & funding, career growth and student success</strong>. Each
            solution is built to stand alone — but becomes exponentially more valuable when used
            together.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <EcosystemDiagram />
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-16 sm:px-6">
        <div className="space-y-8">
          {solutions.map((s) => (
            <div
              key={s.title}
              className="grid gap-6 rounded-2xl border border-border bg-card p-6 shadow-soft sm:grid-cols-[96px_1fr] sm:p-8"
            >
              <div className={`grid h-20 w-20 place-items-center rounded-2xl ring-1 ${s.tone}`}>
                <s.icon className="h-9 w-9" />
              </div>
              <div>
                <h2 className="font-serif text-2xl font-semibold text-primary">{s.title}</h2>
                <p className="mt-1 text-sm font-medium text-primary">{s.tagline}</p>
                <p className="mt-3 text-muted-foreground">{s.body}</p>
                {s.bullets.length > 0 && (
                  <ul className="mt-4 space-y-2 text-sm">
                    {s.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" />
                        <span className="text-foreground">{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-12 rounded-3xl bg-surface-tint p-8 text-center ring-1 ring-primary/10 sm:p-12">
          <h3 className="font-serif text-2xl font-semibold text-primary sm:text-3xl">
            The all-in-one student ecosystem.
          </h3>
          <p className="mx-auto mt-3 max-w-2xl text-muted-foreground">
            Grow-Link connects living, funding, protection, and career pathways into one intelligent
            platform — empowering students to thrive, succeed, and transition confidently into the
            future.
          </p>
        </div>
      </section>
    </SiteLayout>
  );
}
