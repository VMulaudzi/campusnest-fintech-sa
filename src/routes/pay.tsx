import { PillarCrossLinks } from "@/components/pillar-cross-links";
import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Wallet,
  QrCode,
  CreditCard,
  History,
  Receipt,
  BadgeCheck,
  Eye,
  ShieldCheck,
  FileBarChart,
  Store,
  FileText,
  Calculator,
  Badge,
  Send,
  Bell,
  AlertCircle,
  GraduationCap,
  Building2,
  CheckCircle,
  LineChart,
  Fingerprint,
  Lock,
  ScanFace,
  Vault,
  Landmark,
  Banknote,
  ArrowRight,
  ArrowUpRight,
} from "lucide-react";

export const Route = createFileRoute("/pay")({
  head: () => ({
    meta: [
      { title: "Grow-Link Pay — Secure student funding for NextGen" },
      {
        name: "description",
        content:
          "Making education more accessible. Grow-Link Pay is comprehensive financial infrastructure connecting universities, bursary providers, accommodation providers, merchants, employers, parents, and students through one secure ecosystem.",
      },
      { property: "og:title", content: "Grow-Link Pay" },
      {
        property: "og:description",
        content:
          "Secure, controlled, student-focused payments for bursaries, universities, sponsors, parents, merchants and employers.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PayPage,
});

const features = [
  {
    icon: Wallet,
    title: "Student Wallet",
    tagline: "Your money, your rules, your goals.",
    bullets: [
      "Multi-wallet allowances for tuition, accommodation, books and living expenses.",
      "QR code payments at approved merchants and residences.",
      "Virtual card for secure online and in-store spend.",
      "Real-time balance, transaction history and digital receipts.",
    ],
  },
  {
    icon: FileBarChart,
    title: "Bursary Dashboard",
    tagline: "Fund with clarity and confidence.",
    bullets: [
      "Allocate funding and set category-level spending rules.",
      "View utilization and prevent misuse before it happens.",
      "Generate audit reports and compliance monitoring.",
      "Every disbursement traceable back to the source funder.",
    ],
  },
  {
    icon: Store,
    title: "Merchant Portal",
    tagline: "Verified merchants, faster settlement.",
    bullets: [
      "Submit payment requests and invoice students directly.",
      "Verify student authorization before checkout.",
      "Track settlement status and automate reconciliation.",
      "Join a trusted network of accommodation, bookshops, canteens and computer suppliers.",
    ],
  },
  {
    icon: Send,
    title: "Parent Portal",
    tagline: "Support from anywhere, instantly.",
    bullets: [
      "Send funds to a student wallet in seconds.",
      "Track spending by category and merchant.",
      "Emergency transfers with real-time notifications.",
      "Stay informed without needing shared login details.",
    ],
  },
  {
    icon: GraduationCap,
    title: "University Portal",
    tagline: "Campus-wide financial oversight.",
    bullets: [
      "Approve disbursements and verify accommodation payments.",
      "Monitor student spending against bursary rules.",
      "Run financial reporting and compliance analytics.",
      "Reconcile institutional accounts with a full audit trail.",
    ],
  },
  {
    icon: ShieldCheck,
    title: "Security by design",
    tagline: "Protected at every layer.",
    bullets: [
      "Biometric authentication and multi-factor authentication.",
      "AI fraud detection and real-time transaction monitoring.",
      "End-to-end encryption and verified merchant network.",
      "Full audit trail for every payment and approval.",
    ],
  },
];

const securityPoints = [
  { icon: Fingerprint, text: "Biometric authentication" },
  { icon: Lock, text: "Multi-factor authentication" },
  { icon: ScanFace, text: "AI fraud detection" },
  { icon: ShieldCheck, text: "End-to-end encryption" },
  { icon: Eye, text: "Real-time transaction monitoring" },
  { icon: BadgeCheck, text: "Verified merchant network" },
  { icon: FileText, text: "Full audit trail" },
];

function PayPage() {
  return (
    <SiteLayout>
      {/* HERO */}
      <section className="relative overflow-hidden border-b border-border bg-surface-tint">
        <div className="pointer-events-none absolute inset-0 opacity-70">
          <div className="absolute -left-24 top-16 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
          <div className="absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-accent/10 blur-3xl" />
        </div>
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-24">
          <div className="mx-auto max-w-4xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent-ink">
              NextGen's trusted student financial operating system
            </p>
            <h1 className="mt-4 font-serif text-4xl font-semibold tracking-tight text-primary sm:text-5xl lg:text-6xl">
              Grow-Link Pay
            </h1>
            <p className="mt-4 text-lg font-medium tracking-wide text-primary sm:text-xl">
              Fund a future. Support a student. Strengthen success.
            </p>
            <p className="mx-auto mt-6 max-w-3xl text-lg text-muted-foreground">
              Grow-Link is comprehensive financial infrastructure for the student ecosystem,
              connecting universities, bursary providers, accommodation providers, merchants,
              employers, parents, and students through a single secure ecosystem.
            </p>
            <p className="mx-auto mt-4 max-w-3xl text-base text-muted-foreground">
              Grow-Link Pay ensures every rand allocated for education reaches its intended purpose
              while giving students greater control, transparency, and financial independence.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button
                asChild
                size="lg"
                className="bg-accent text-accent-foreground hover:bg-accent/90"
              >
                <Link to="/auth" search={{ mode: "signup" as const }}>
                  Get started <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/funders">For funders</Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="border-primary/20 bg-card text-primary hover:bg-primary/5"
              >
                <Link to="/contact">
                  Talk to us <ArrowUpRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* OVERVIEW */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="rounded-3xl bg-gradient-to-br from-primary to-[oklch(0.26_0.11_266)] p-8 text-primary-foreground shadow-2xl sm:p-12">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">Overview</p>
            <h2 className="mt-3 font-serif text-2xl font-semibold sm:text-3xl">
              A secure digital payment platform built for student funding.
            </h2>
            <p className="mt-4 text-primary-foreground/80">
              Unlike a traditional wallet, Grow-Link Pay ensures that funding is spent only for its
              intended purpose through intelligent approval workflows and merchant verification.
              Bursaries, universities, sponsors, parents, and employers allocate and monitor funds;
              students get controlled access to approved payments.
            </p>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="mb-12 text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-ink">
            Key features
          </p>
          <h2 className="mt-2 font-serif text-3xl font-semibold text-primary sm:text-4xl">
            Every stakeholder, one secure ecosystem.
          </h2>
        </div>
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <Card key={f.title} className="border-border/70">
              <CardContent className="flex h-full flex-col p-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <f.icon className="h-6 w-6" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-primary">{f.title}</h3>
                <p className="mt-1 text-sm font-medium text-accent-ink">{f.tagline}</p>
                <ul className="mt-4 flex-1 space-y-2 text-sm text-muted-foreground">
                  {f.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2">
                      <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* SECURITY */}
      <section className="border-y border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.2fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-accent-ink">
                Security
              </p>
              <h2 className="mt-2 font-serif text-3xl font-semibold text-primary sm:text-4xl">
                Trust built into every transaction.
              </h2>
              <p className="mt-4 text-muted-foreground">
                We combine biometric verification, multi-factor authentication, AI fraud detection
                and end-to-end encryption so students, funders, parents and institutions can
                transact with confidence.
              </p>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {securityPoints.map((p) => (
                  <div key={p.text} className="flex items-center gap-3 rounded-xl bg-secondary p-3">
                    <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">
                      <p.icon className="h-4 w-4" />
                    </div>
                    <span className="text-sm font-medium text-foreground">{p.text}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-3xl bg-surface-tint p-8 ring-1 ring-primary/10 sm:p-12">
              <div className="flex items-center gap-3">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-primary text-primary-foreground">
                  <Vault className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-accent-ink">
                    Escrow protection
                  </p>
                  <h3 className="font-serif text-2xl font-semibold text-primary">
                    Funds held safely.
                  </h3>
                </div>
              </div>
              <p className="mt-4 text-muted-foreground">
                Funds are placed in an Escrow Account managed by the Banking Partner, University or
                Bursary. Deductions are made against the escrow only when authorized, and an Escrow
                Agent is appointed to safeguard every stakeholder.
              </p>
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-card p-4 text-center shadow-sm">
                  <Landmark className="mx-auto h-6 w-6 text-primary" />
                  <p className="mt-2 text-xs font-medium text-muted-foreground">
                    Banking Partner / University / Bursary
                  </p>
                </div>
                <div className="rounded-xl bg-card p-4 text-center shadow-sm">
                  <Banknote className="mx-auto h-6 w-6 text-primary" />
                  <p className="mt-2 text-xs font-medium text-muted-foreground">
                    Deductions on Escrow
                  </p>
                </div>
                <div className="rounded-xl bg-card p-4 text-center shadow-sm">
                  <ShieldCheck className="mx-auto h-6 w-6 text-primary" />
                  <p className="mt-2 text-xs font-medium text-muted-foreground">
                    Escrow Agent appointed
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="overflow-hidden rounded-3xl bg-primary p-10 text-primary-foreground shadow-2xl sm:p-14">
          <div className="mx-auto max-w-3xl text-center">
            <h2 className="font-serif text-3xl font-semibold sm:text-4xl">
              Ready to make every rand count?
            </h2>
            <p className="mt-4 text-primary-foreground/80">
              Join universities, funders, parents, merchants and students who are building NextGen's
              most trusted student payment ecosystem.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button
                asChild
                size="lg"
                className="bg-accent text-accent-foreground hover:bg-accent/90"
              >
                <Link to="/auth" search={{ mode: "signup" as const }}>
                  Create your account <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="border-primary-foreground/30 bg-transparent text-primary-foreground hover:bg-card/10 hover:text-primary-foreground"
              >
                <Link to="/contact">Request a demo</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
      <PillarCrossLinks current="pay" />
    </SiteLayout>
  );
}
