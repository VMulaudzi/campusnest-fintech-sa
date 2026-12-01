import { PillarCrossLinks } from "@/components/pillar-cross-links";
import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Brain, Compass, Bell, Briefcase, ArrowRight, Linkedin } from "lucide-react";
import { CAREER_FIELDS, CAREER_FIELD_GROUPS } from "@/lib/nexus-fields";

export const Route = createFileRoute("/nexus")({
  head: () => ({
    meta: [
      { title: "Grow-Link Nexus — Bursaries, internships, learnerships & jobs" },
      { name: "description", content: "Grow-Link Nexus connects students and graduates in every field — teaching, social work, law, health, trades and TVET — with bursaries, internships, apprenticeships, graduate programmes and jobs." },
      { property: "og:title", content: "Grow-Link Nexus" },
      { property: "og:description", content: "Your journey doesn't end with graduation — it begins here. Internships, graduate programmes, mentors, and entrepreneurship opportunities." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: NexusPage,
});

const items = [
  { icon: Compass, title: "Opportunity hub", body: "Bursaries, internships, learnerships, graduate programmes, jobs and entrepreneurship calls in one feed." },
  { icon: Brain, title: "Smart matching & coach", body: "Personalised match scores, eligibility explainers, CV review and interview prep." },
  { icon: Bell, title: "Smart notifications", body: "Alerts by email, SMS and WhatsApp when a high-match opportunity opens or closes soon." },
  { icon: Briefcase, title: "Employer portal", body: "Recruiters post roles and track impressions, views, clicks and applications." },
  { icon: Linkedin, title: "LinkedIn profile builder", body: "Step-by-step setup plus a headline, About section and skills written from the student's own details." },
];

function NexusPage() {
  return (
    <SiteLayout>
      <section className="border-b border-border bg-surface-tint">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-24">
          <p className="text-xs font-semibold uppercase tracking-wider text-violet">Nexus</p>
          <h1 className="mt-2 max-w-3xl font-serif text-4xl font-semibold tracking-tight text-primary sm:text-5xl">
            Grow-Link Nexus
          </h1>
          <p className="mt-3 font-serif text-xl text-violet">
            Your journey doesn’t end with graduation — it begins here.
          </p>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            Grow-Link Nexus is your gateway to the world beyond campus. We connect you with
            internships, graduate programmes, mentors, entrepreneurship opportunities, and employers
            who are looking for talent like yours.
          </p>
          <p className="mt-4 max-w-2xl text-base text-muted-foreground">
            Whether your ambition is to build a successful career, launch your own business, or grow
            your professional network, Nexus gives you the opportunities, connections, and support to
            help you succeed. Because your qualification is only the beginning.
          </p>
          <p className="mt-4 text-sm font-semibold uppercase tracking-wider text-violet">
            Connect. Grow. Succeed.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="btn-violet">
              <Link to="/portal/nexus">Open Nexus <ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
            <Button asChild size="lg" variant="outline"><Link to="/auth" search={{ mode: "signup" as const }}>Create an account</Link></Button>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <h2 className="font-serif text-2xl font-semibold text-primary sm:text-3xl">Key features</h2>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((m) => (
            <Card key={m.title} className="h-full border-border/70">
              <CardContent className="p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-soft text-violet-soft-foreground">
                  <m.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-primary">{m.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{m.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="mt-14">
          <h2 className="font-serif text-2xl font-semibold text-primary sm:text-3xl">Every field, every path</h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Nexus isn’t only for business and tech. We list opportunities for professions, public service, science and health,
            and technical and vocational careers — including TVET, NCV and artisan programmes.
          </p>
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {CAREER_FIELD_GROUPS.map((g) => (
              <Card key={g} className="border-border/70">
                <CardContent className="p-5">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-violet">{g}</h3>
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {CAREER_FIELDS.filter((f) => f.group === g).map((f) => (
                      <li key={f.id}>
                        <Link
                          to="/opportunities"
                          search={{ page: 1, per: 10, q: "", type: "all", field: f.id }}
                          className="inline-block rounded-full border border-border px-2.5 py-1 text-xs text-foreground hover:bg-muted"
                        >
                          {f.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        <div className="mt-12 rounded-3xl bg-primary p-8 text-primary-foreground sm:p-12">
          <h2 className="font-serif text-2xl font-semibold sm:text-3xl">
            Find your next opportunity
          </h2>
          <p className="mt-3 max-w-2xl text-primary-foreground/80">
            Browse open bursaries, internships and graduate roles, or create a profile to get matched
            automatically.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild size="lg" className="btn-violet">
              <Link to="/opportunities" search={{ page: 1, per: 10, q: "", type: "all" }}>
                Browse opportunities <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-primary-foreground/30 bg-transparent text-primary-foreground hover:bg-card/10 hover:text-primary-foreground"
            >
              <Link to="/contact">Talk to our team</Link>
            </Button>
          </div>
        </div>
      </section>

      <PillarCrossLinks current="nexus" />
    </SiteLayout>

  );
}
