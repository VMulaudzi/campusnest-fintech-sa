import { createFileRoute } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { GrowLinkMark } from "@/components/grow-link-mark";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About — Grow-Link" },
      { name: "description", content: "Grow-Link is a student fintech platform connecting students to financial tools, trusted partners, services and opportunities." },
      { property: "og:title", content: "About Grow-Link" },
      { property: "og:description", content: "One campus. Connected. A connected ecosystem where students can learn, grow and thrive." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: About,
});

function About() {
  return (
    <SiteLayout>
      <section className="bg-hero text-primary-foreground">
        <div className="mx-auto max-w-4xl px-4 py-20 sm:px-6">
          <GrowLinkMark size="lg" className="mb-6" />
          <p className="text-xs uppercase tracking-wider text-primary-foreground/70">About</p>
          <h1 className="mt-3 font-serif text-4xl font-semibold sm:text-5xl">
            Every student begins with ambition, talent, and the potential to shape the future.
          </h1>
          <p className="mt-4 max-w-2xl text-primary-foreground/80">
            Too often, financial barriers, fragmented support systems, and limited access to
            opportunities stand in the way. Grow-Link was created to connect the dots.
          </p>
        </div>
      </section>
      <section className="mx-auto max-w-4xl space-y-10 px-4 py-16 sm:px-6">
        <div className="space-y-4 text-lg text-muted-foreground">
          <p>
            We are a student fintech platform building a connected ecosystem where students can
            seamlessly access the financial tools, knowledge, services, and opportunities they need to
            succeed.
          </p>
          <p>
            By bringing together students, educational institutions, financial partners, employers, and
            service providers on one platform, we simplify the student journey and create pathways for
            lifelong success.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-card p-6 shadow-soft">
            <h2 className="font-serif text-2xl font-semibold text-primary">Our Vision</h2>
            <p className="mt-3 text-muted-foreground">
              To build a connected ecosystem where every student has the financial confidence,
              support, and opportunities to realise their full potential.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-6 shadow-soft">
            <h2 className="font-serif text-2xl font-semibold text-primary">Our Mission</h2>
            <p className="mt-3 text-muted-foreground">
              To empower student success by connecting students to innovative financial solutions,
              trusted partners, and life-changing opportunities through an inclusive digital platform.
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-6 shadow-soft">
          <h2 className="font-serif text-2xl font-semibold text-primary">Our Values</h2>
          <p className="mt-3 text-muted-foreground">
            We are driven by purpose, strengthened by connection, guided by integrity, inspired by
            innovation, committed to inclusion, and measured by our impact.
          </p>
          <p className="mt-3 text-muted-foreground">
            At Grow-Link, we believe student success is never achieved in isolation. It happens when
            people, technology, and opportunities come together in one connected system that enables
            every student to learn, grow, and thrive.
          </p>
        </div>
      </section>
    </SiteLayout>
  );
}
