import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { CaptionedVideo } from "@/components/captioned-video";
import { Building2, GraduationCap, HandCoins, PlayCircle, Wrench } from "lucide-react";
import { DEMO_VIDEOS } from "@/lib/demo-videos";

export const Route = createFileRoute("/demo")({
  head: () => ({
    meta: [
      { title: "See how Grow-Link works — Demo" },
      {
        name: "description",
        content:
          "Watch a short video and walk through how Grow-Link connects students, residences, universities and funders — from application to graduation.",
      },
      { property: "og:title", content: "See how Grow-Link works" },
      {
        property: "og:description",
        content:
          "A short tour of the Grow-Link ecosystem: student housing, residence management, university oversight and funder payments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Demo,
});

const STEPS = [
  {
    icon: GraduationCap,
    title: "Students",
    body: "Find an accredited residence, apply in minutes, sign your lease digitally and track your funding, rent and maintenance from one portal.",
  },
  {
    icon: Building2,
    title: "Residences & landlords",
    body: "List buildings, approve applicants, allocate rooms and beds, log maintenance and invoice — all scoped per building.",
  },
  {
    icon: Wrench,
    title: "Universities",
    body: "See occupancy per residence, review full accreditation reports and documents, approve providers and track your funded students.",
  },
  {
    icon: HandCoins,
    title: "Funders",
    body: "Upload bursary lists, match students by student number and disburse allowances through Grow-Link Pay with a full audit trail.",
  },
];

function Demo() {
  const [featured, ...rest] = DEMO_VIDEOS;

  return (
    <SiteLayout>
      <div className="gl-editorial">
        <section className="gl-editorial-hero gl-editorial-hero-nexus">
          <div className="gl-editorial-hero-grid">
            <div className="gl-editorial-hero-copy">
              <p className="gl-editorial-kicker">[ WATCH THE ECOSYSTEM ]</p>
              <h1>See how<br /><span>Grow-Link works.</span></h1>
              <p className="gl-editorial-lede">A short tour of the platform that keeps students, universities, residences and funders moving together.</p>
            </div>
            <div className="gl-editorial-hero-index"><span>STUDENTS</span><span>RESIDENCES</span><span>UNIVERSITIES</span><span>FUNDERS</span></div>
          </div>
        </section>
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6">

      <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-14">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-ink">
            Watch the videos
          </p>
          <h2 className="mt-2 font-serif text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">
            Grow-Link, in your own time.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground">
            Every video carries English captions, so you can follow the whole story with the
            sound off — on a phone, on a train, anywhere.
          </p>
        </div>

        <div className="mx-auto mt-8 max-w-3xl">
          <CaptionedVideo
            src={featured.src}
            captions={featured.captions}
            captionsBuiltIn={featured.captionsBuiltIn}
            poster={featured.poster}
            title={featured.title}
          />
          <p className="mt-4 flex items-center gap-2 text-lg font-semibold">
            <PlayCircle className="h-5 w-5 text-primary" aria-hidden /> {featured.title}
          </p>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{featured.desc}</p>
        </div>

        <div className="mx-auto mt-12 grid max-w-4xl gap-8 sm:gap-10 lg:grid-cols-2">
          {rest.map((v) => (
            <div key={v.id} className="min-w-0">
              <CaptionedVideo
                src={v.src}
                captions={v.captions}
                captionsBuiltIn={v.captionsBuiltIn}
                poster={v.poster}
                title={v.title}
              />
              <p className="mt-4 flex items-center gap-2 text-lg font-semibold">
                <PlayCircle className="h-5 w-5 text-primary" aria-hidden /> {v.title}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">{v.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 pb-14 sm:px-6">
        <h2 className="text-center font-serif text-2xl font-semibold sm:text-3xl">One platform, four journeys</h2>
        <div className="mx-auto mt-6 max-w-3xl grid gap-4 sm:grid-cols-2">
          {STEPS.map((s) => (
            <div key={s.title} className="rounded-xl border bg-card p-6">
              <s.icon className="h-6 w-6 text-primary" aria-hidden />
              <h3 className="mt-3 text-lg font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{s.body}</p>
            </div>
          ))}
        </div>
      </section>
      </div>
      <section className="border-t bg-muted/40">
        <div className="mx-auto max-w-4xl px-4 py-14 text-center sm:px-6">
          <h2 className="font-serif text-3xl font-semibold">Want a guided walkthrough?</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
            We run tailored demos for universities, institutions and funders — with your own
            numbers and buildings.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button asChild size="lg">
              <Link to="/contact" search={{ audience: "institution" }}>
                Request an institution demo
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/contact" search={{ audience: "funder" }}>
                Request a funder demo
              </Link>
            </Button>
          </div>
        </div>
      </section>
      </div>
    </SiteLayout>
  );
}
