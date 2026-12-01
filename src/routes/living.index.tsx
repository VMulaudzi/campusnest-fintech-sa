import { PillarCrossLinks } from "@/components/pillar-cross-links";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Building2, ShieldCheck, Search, Wrench, ReceiptText, ArrowRight, ClipboardCheck, GraduationCap } from "lucide-react";
import { trackApplyClick } from "@/lib/apply-tracking";

export const Route = createFileRoute("/living/")({
  head: () => ({
    meta: [
      { title: "Grow-Link Student Living — Managed student accommodation" },
      { name: "description", content: "A place to live. A place to succeed. Safe, accredited, professionally managed student accommodation — find your residence, secure your space, report maintenance, and thrive." },
      { property: "og:title", content: "Grow-Link Student Living" },
      { property: "og:description", content: "Feel safe, supported, and at home while you focus on your studies — accredited, managed student accommodation in one platform." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LivingHome,
});

const managed = [
  { icon: ShieldCheck, title: "Accreditation", body: "Scorecard-based inspections, remediation plans and star ratings per residence." },
  { icon: ClipboardCheck, title: "Intake & exit", body: "Bed-level asset verification with photo evidence and student acknowledgement." },
  { icon: ReceiptText, title: "Rental management", body: "Monthly invoices per allocation, payment status and statements." },
  { icon: Wrench, title: "Maintenance", body: "Student, house-rep and staff reporting routed to the right service provider." },
];

function LivingHome() {
  return (
    <div>
      <section className="border-b border-border bg-surface-tint">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-24">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-ink">Student Living</p>
          <h1 className="mt-2 max-w-3xl font-serif text-4xl font-semibold tracking-tight text-primary sm:text-5xl">
            Grow-Link Student Living
          </h1>
          <p className="mt-3 font-serif text-xl text-accent-ink">
            Feel safe, supported, and at home while you focus on your studies.
          </p>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            Welcome to Grow-Link Student Living — a trusted platform created to help you find safe,
            accredited, and professionally managed accommodation where you can feel comfortable and
            belong. Find the right residence, secure your space, report maintenance, access the
            support you need, and stay connected with your student community — all in one convenient
            platform. With Grow-Link by your side, student living feels simpler, safer, and more
            supportive, so you can settle in with confidence and thrive.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="bg-accent text-accent-foreground hover:bg-accent/90">
              <Link to="/portal/housing/apply" search={{ accommodation: undefined }} onClick={() => trackApplyClick("living_home_hero")}>Apply for accommodation <ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/living/residences">Browse accredited residences</Link>
            </Button>
            <Button asChild size="lg" variant="ghost">
              <Link to="/living/find">Find accommodation near my campus</Link>
            </Button>

            <Button asChild size="lg" variant="ghost">
              <Link to="/living/list-your-property">List your property</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <h2 className="font-serif text-2xl font-semibold text-primary sm:text-3xl">What "managed" means</h2>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {managed.map((m) => (
            <Card key={m.title} className="border-border/70">
              <CardContent className="p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/15 text-accent-ink">
                  <m.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-primary">{m.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{m.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="border-y border-border bg-card">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-16 sm:px-6 md:grid-cols-2 lg:grid-cols-3">
          <Card className="border-border/70">
            <CardContent className="p-8">
              <Building2 className="h-6 w-6 text-primary" />
              <h3 className="mt-4 font-serif text-xl font-semibold text-primary">For accommodation providers</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Apply to have your residence managed on Grow-Link. We handle accreditation readiness,
                student intake and exit verification, rent invoicing and maintenance coordination. On
                approval we email you a quotation — management only activates once you accept it.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                <Button asChild><Link to="/living/list-your-property">Apply to list your property</Link></Button>
                <Button asChild variant="outline"><Link to="/admin/provider-dashboard">Landlord dashboard</Link></Button>
              </div>

            </CardContent>
          </Card>
          <Card className="border-border/70">
            <CardContent className="p-8">
              <Search className="h-6 w-6 text-primary" />
              <h3 className="mt-4 font-serif text-xl font-semibold text-primary">For students</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Registered to a university and campus? Apply for a managed room. Not placed yet? Use the
                Smart finder to explore accommodation options around any campus in the country.
              </p>
              <div className="mt-6 flex gap-2">
                <Button asChild><Link to="/portal/housing/apply" search={{ accommodation: undefined }}>Apply now</Link></Button>
                <Button asChild variant="outline"><Link to="/living/find">Find options</Link></Button>
              </div>
            </CardContent>
          </Card>
          <Card className="border-border/70">
            <CardContent className="p-8">
              <GraduationCap className="h-6 w-6 text-primary" />
              <h3 className="mt-4 font-serif text-xl font-semibold text-primary">For universities</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Give your bursary and placement teams a verified, accredited residence directory. Improve
                retention, protect bursary spend, and reduce placement admin with room-level data and
                funding integrations.
              </p>
              <Button asChild className="mt-6" variant="outline">
                <Link to="/living/partners">Partner with us</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </section>
      <PillarCrossLinks current="living" />
    </div>
  );
}
