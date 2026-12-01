import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import wordmark from "@/assets/grow-link-wordmark.png.asset.json";
import { CaptionedVideo } from "@/components/captioned-video";
import { DEMO_VIDEOS } from "@/lib/demo-videos";
import {
  Home,
  Briefcase,
  ArrowRight,
  Wallet,
  ArrowUpRight,
  GraduationCap,
} from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Grow-Link — NextGen's Connected Growth Ecosystem" },
      {
        name: "description",
        content:
          "Grow-Link is a fully connected student-success ecosystem — safe, modern accommodation, funding support, secure bursary management, and career opportunities. You in mind. Our focus.",
      },
      { property: "og:title", content: "Grow-Link — One campus. Connected." },
      {
        property: "og:description",
        content:
          "A fully connected student-success ecosystem for modern living, intelligent funding, digital bursaries, protection and career pathways.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:image", content: "https://campusnest-fintech-sa.lovable.app/grow-link-logo.png" },
      { name: "twitter:image", content: "https://campusnest-fintech-sa.lovable.app/grow-link-logo.png" },
    ],
  }),
  component: Index,
});

const pillars = [
  {
    icon: Home,
    title: "Grow-Link Student Living",
    tagline: "A place to live. A place to succeed.",
    body: "Professionally managed, accredited student accommodation — connecting students with trusted residences while enabling seamless property management, maintenance, compliance, and communication.",
    to: "/living" as const,
    cta: "Explore Student Living",
  },
  {
    icon: Wallet,
    title: "Grow-Link Pay",
    tagline: "Making education more accessible.",
    body: "A secure digital payments and financial management platform that simplifies tuition, accommodation, and student-related payments with flexible funding solutions.",
    to: "/pay" as const,
    cta: "Explore Grow-Link Pay",
  },
  {
    icon: Briefcase,
    title: "Grow-Link Nexus",
    tagline: "Where your future begins.",
    body: "The career and opportunity platform connecting students with internships, graduate programmes, mentors, entrepreneurship, and employment opportunities.",
    to: "/nexus" as const,
    cta: "Explore Nexus",
  },
  {
    icon: GraduationCap,
    title: "Grow-Link Thrive",
    tagline: "Supporting your success every day.",
    body: "The student success platform providing academic, personal, financial, and wellbeing support — helping students stay engaged, overcome challenges, and graduate with confidence.",
    to: "/thrive" as const,
    cta: "Explore Thrive",
  },
];

const stats = [
  { value: "4", label: "Connected services" },
  { value: "1", label: "Sign-in for everything" },
  { value: "24/7", label: "Support and updates" },
];

function Index() {
  return (
    <SiteLayout>
      {/* HERO */}
      <section className="relative overflow-hidden bg-secondary">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/2 top-[-18rem] h-[36rem] w-[52rem] -translate-x-1/2 rounded-full bg-primary/10 blur-[120px]" />
          <div className="absolute bottom-[-14rem] right-[-10rem] h-[28rem] w-[28rem] rounded-full bg-accent/20 blur-[110px]" />
        </div>

        <div className="relative mx-auto max-w-5xl px-6 pb-20 pt-20 text-center sm:pt-28 lg:pb-28">
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/10 bg-card/70 px-4 py-1.5 text-[11px] font-medium uppercase tracking-[0.18em] text-primary shadow-sm backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
            NextGen's connected growth ecosystem
          </span>

          <h1 className="mx-auto mt-8 max-w-4xl font-serif text-5xl font-semibold leading-[1.02] tracking-[-0.03em] text-primary sm:text-6xl lg:text-7xl">
            A link for <span className="text-accent-ink">growth.</span>
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-balance text-lg leading-relaxed text-muted-foreground sm:text-xl">
            Live well, fund your studies, get supported and start your career — all in one calm,
            connected place built around you.
          </p>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Button
              asChild
              size="lg"
              className="rounded-full bg-accent px-7 text-accent-foreground shadow-lg shadow-accent/20 transition hover:bg-accent/90"
            >
              <Link to="/auth" search={{ mode: "signup" as const }}>
                Get started <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="ghost"
              className="rounded-full px-6 text-primary hover:bg-primary/5"
            >
              <Link to="/living">
                Find accommodation <ArrowUpRight className="ml-1.5 h-4 w-4" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="rounded-full px-6"
            >
              <Link to="/demo">
                ▶ Watch the videos
              </Link>
            </Button>
          </div>

          {/* Brand panel */}
          <div className="relative mx-auto mt-14 w-full max-w-2xl px-2">
            <div className="relative flex items-center justify-center overflow-hidden rounded-2xl bg-logo-surface px-5 py-4 shadow-[0_24px_60px_-28px_oklch(0.2_0.08_266/0.5)] ring-1 ring-primary/10 sm:px-8 sm:py-5">
              <img
                src={wordmark.url}
                alt="Grow-Link"
                className="block h-auto w-full max-w-md object-contain object-center sm:max-w-lg"
              />
            </div>
          </div>

          <dl className="mx-auto mt-12 grid max-w-2xl grid-cols-3 gap-6 border-t border-border/70 pt-8">
            {stats.map((s) => (
              <div key={s.label}>
                <dt className="sr-only">{s.label}</dt>
                <dd className="font-serif text-3xl font-semibold tracking-tight text-primary">
                  {s.value}
                </dd>
                <p className="mt-1 text-xs uppercase tracking-wider text-muted-foreground">{s.label}</p>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* DEMO SHOWCASE */}
      <section className="bg-primary text-primary-foreground">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
              Watch it work
            </p>
            <h2 className="mt-3 font-serif text-4xl font-semibold tracking-[-0.02em] sm:text-5xl">
              See Grow-Link in action.
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-lg leading-relaxed text-primary-foreground/80">
              An 80-second film for universities — accreditation results, NSFAS ratios, Wi-Fi
              tests, stamped photos and funding. Captions are built in, so you can watch with
              the sound off.
            </p>
          </div>

          <div className="mx-auto mt-10 max-w-4xl">
            <CaptionedVideo
              src={DEMO_VIDEOS[0].src}
              captions={DEMO_VIDEOS[0].captions}
              captionsBuiltIn={DEMO_VIDEOS[0].captionsBuiltIn}
              poster={DEMO_VIDEOS[0].poster}
              title={DEMO_VIDEOS[0].title}
            />
          </div>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button
              asChild
              size="lg"
              className="rounded-full bg-accent px-7 text-accent-foreground hover:bg-accent/90"
            >
              <Link to="/demo">
                Watch all five films <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="rounded-full border-primary-foreground/25 bg-transparent px-7 text-primary-foreground hover:bg-card/10 hover:text-primary-foreground"
            >
              <Link to="/contact" search={{ audience: "institution" as const }}>
                Request a demo
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* INTRO NARRATIVE */}
      <section className="border-y border-border bg-card">
        <div className="mx-auto max-w-3xl px-6 py-20 text-center sm:py-24">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-ink">
            One ecosystem
          </p>
          <h2 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.02em] text-primary sm:text-4xl">
            Every step of the student journey.
          </h2>
          <p className="mt-6 text-lg leading-relaxed text-muted-foreground">
            From your first day at your institution to the day you graduate — and long after —
            Grow-Link keeps students, universities, residences, funders and employers moving
            together, with less paperwork and no waiting around.
          </p>
        </div>
      </section>

      {/* PILLARS */}
      <section className="bg-secondary">
        <div className="mx-auto max-w-6xl px-6 py-20 sm:py-24">
          <div className="mx-auto mb-14 max-w-2xl text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-ink">
              One platform. Endless opportunities.
            </p>
            <h2 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.02em] text-primary sm:text-4xl">
              Grow-Link ecosystem.
            </h2>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            {pillars.map((p, i) => (
              <Card
                key={p.title}
                className="group flex flex-col rounded-3xl border-border/60 bg-card/80 shadow-sm backdrop-blur transition duration-300 hover:-translate-y-1 hover:shadow-xl"
              >
                <CardContent className="flex flex-1 flex-col p-8">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                      [
                        "bg-accent/15 text-accent-ink",
                        "bg-primary/10 text-primary",
                        "bg-accent/25 text-primary",
                        "bg-primary/15 text-primary",
                      ][i]
                    }`}
                  >
                    <p.icon className="h-5 w-5" aria-hidden />
                  </div>
                  <h3 className="mt-6 text-xl font-semibold tracking-[-0.01em] text-primary">
                    {p.title}
                  </h3>
                  <p className="mt-1.5 text-sm font-medium text-accent-ink">{p.tagline}</p>
                  <p className="mt-3 flex-1 text-[15px] leading-relaxed text-muted-foreground">
                    {p.body}
                  </p>
                  <Link
                    to={p.to}
                    className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-primary transition group-hover:gap-2.5"
                  >
                    {p.cta} <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="overflow-hidden rounded-[2rem] bg-gradient-to-br from-primary to-[oklch(0.26_0.11_266)] px-8 py-16 text-center text-primary-foreground shadow-[0_30px_80px_-40px_oklch(0.2_0.08_266/0.8)] sm:px-16">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
            Connecting students. Empowering success.
          </p>
          <h2 className="mx-auto mt-4 max-w-2xl font-serif text-3xl font-semibold tracking-[-0.02em] sm:text-4xl">
            One campus. Connected.
          </h2>
          <p className="mx-auto mt-5 max-w-xl leading-relaxed text-primary-foreground/80">
            Join a community that believes in your potential and helps you move boldly toward a
            brighter future.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Button
              asChild
              size="lg"
              className="rounded-full bg-accent px-7 text-accent-foreground hover:bg-accent/90"
            >
              <Link to="/auth" search={{ mode: "signup" as const }}>
                Sign up free <ArrowUpRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="rounded-full border-primary-foreground/25 bg-transparent px-7 text-primary-foreground hover:bg-card/10 hover:text-primary-foreground"
            >
              <Link to="/contact">Talk to us</Link>
            </Button>
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-4 text-sm text-primary-foreground/80">
            <Link to="/contact" search={{ audience: "institution" as const }} className="underline underline-offset-4 hover:text-primary-foreground">
              Institution demo
            </Link>
            <Link to="/contact" search={{ audience: "funder" as const }} className="underline underline-offset-4 hover:text-primary-foreground">
              Funder demo
            </Link>
          </div>
        </div>
      </section>
    </SiteLayout>
  );
}
