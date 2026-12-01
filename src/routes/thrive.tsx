import { PillarCrossLinks } from "@/components/pillar-cross-links";
import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  ArrowRight,
  BookOpen,
  ClipboardList,
  HeartPulse,
  MonitorSmartphone,
  Users,
} from "lucide-react";

export const Route = createFileRoute("/thrive")({
  head: () => ({
    meta: [
      { title: "Grow-Link Thrive — Student success, retention & graduation" },
      {
        name: "description",
        content:
          "Supporting your success every day. Grow-Link Thrive surrounds students with academic, financial, personal, and wellbeing support — helping you thrive, graduate, and lead.",
      },
      { property: "og:title", content: "Grow-Link Thrive" },
      {
        property: "og:description",
        content: "Empowering students to thrive, graduate, and lead.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ThrivePage,
});

const pillars = [
  {
    icon: BookOpen,
    title: "Academic success",
    body: "Quarterly academic reviews, semester performance analysis, early at-risk identification, recovery plans, study skills coaching and tutor referrals.",
  },
  {
    icon: Users,
    title: "Student success visits",
    body: "Quarterly campus or accommodation visits, one-on-one engagements, welfare assessments, guardian engagement and sponsor progress reports.",
  },
  {
    icon: ClipboardList,
    title: "Case management",
    body: "A dedicated Student Success Advisor, Individual Success Plans, monthly follow-ups for at-risk students and full intervention tracking.",
  },
  {
    icon: HeartPulse,
    title: "Wellness support",
    body: "Mental health referrals, stress management workshops, financial literacy, time management coaching and life skills development.",
  },
  {
    icon: MonitorSmartphone,
    title: "Digital monitoring",
    body: "Academic progress dashboards, attendance and engagement tracking, risk alerts, check-ins, intervention history and sponsor reporting.",
  },
];

const cycle = [
  { q: "Q1", body: "Student onboarding, baseline assessment, academic planning" },
  { q: "Q2", body: "First academic review, campus visit, intervention plans" },
  { q: "Q3", body: "Mid-year performance review, wellness assessment, career readiness" },
  { q: "Q4", body: "Final examinations support, graduation planning, sponsor reporting" },
];

const kpis = [
  "Semester pass rate",
  "Retention rate",
  "Graduation rate",
  "Student engagement score",
  "Intervention success rate",
  "Sponsor satisfaction",
  "Employment or postgraduate placement",
];

function ThrivePage() {
  return (
    <SiteLayout>
      <section className="border-b border-border bg-surface-tint">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-24">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-ink">Thrive</p>
          <h1 className="mt-2 max-w-3xl font-serif text-4xl font-semibold tracking-tight text-primary sm:text-5xl">
            Grow-Link Thrive
          </h1>
          <p className="mt-4 font-serif text-xl text-accent-ink">
            Because your success is about more than passing — it’s about thriving.
          </p>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            Grow-Link Thrive is your personal support system throughout your university journey. We
            help you stay focused, overcome challenges, and achieve your full potential through
            academic support, financial wellness, personal development, and wellbeing.
          </p>
          <p className="mt-4 max-w-2xl text-base text-muted-foreground">
            From your first day on campus to graduation, Thrive surrounds you with the guidance,
            tools, and support you need to succeed with confidence.
          </p>
          <p className="mt-4 text-sm font-semibold uppercase tracking-wider text-accent-ink">
            Supporting you every step of the way, so you can thrive, graduate, and lead.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="bg-accent text-accent-foreground hover:bg-accent/90">
              <Link to="/auth" search={{ mode: "signup" as const }}>
                Get started <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/contact">Talk to us about sponsorship</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <h2 className="font-serif text-2xl font-semibold text-primary">Programme pillars</h2>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {pillars.map((p) => (
            <Card key={p.title} className="border-border/70">
              <CardContent className="p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <p.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-primary">{p.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{p.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="border-y border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <h2 className="font-serif text-2xl font-semibold text-primary">
            Quarterly student success cycle
          </h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {cycle.map((c) => (
              <div key={c.q} className="rounded-2xl border border-border/70 bg-background p-5">
                <div className="text-sm font-semibold text-accent-ink">{c.q}</div>
                <p className="mt-2 text-sm text-muted-foreground">{c.body}</p>
              </div>
            ))}
          </div>

          <h2 className="mt-12 font-serif text-2xl font-semibold text-primary">
            What we measure
          </h2>
          <ul className="mt-4 grid list-inside list-disc gap-1 text-sm text-muted-foreground sm:grid-cols-2 lg:grid-cols-3">
            {kpis.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="rounded-3xl bg-primary p-8 text-primary-foreground sm:p-12">
          <h2 className="font-serif text-2xl font-semibold sm:text-3xl">
            Sponsor a cohort that graduates
          </h2>
          <p className="mt-3 max-w-2xl text-primary-foreground/80">
            Funders can adopt Thrive alongside their bursaries and receive quarterly progress,
            risk and outcome reporting per student and campus.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild size="lg" className="bg-accent text-accent-foreground hover:bg-accent/90">
              <Link to="/auth" search={{ mode: "signup" as const }}>
                Enrol as a funder <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-primary-foreground/30 bg-transparent text-primary-foreground hover:bg-card/10 hover:text-primary-foreground"
            >
              <Link to="/contact">Request the programme brief</Link>
            </Button>
          </div>
        </div>
      </section>

      <PillarCrossLinks current="thrive" />

    </SiteLayout>
  );
}
