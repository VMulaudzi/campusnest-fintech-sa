import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  GraduationCap,
  ShieldCheck,
  MapPin,
  Wallet,
  BarChart3,
  Users,
  ArrowRight,
  Building2,
  ClipboardCheck,
  HeartHandshake,
  CheckCircle2,
  Copy,
} from "lucide-react";
import { PillarCrossLinks } from "@/components/pillar-cross-links";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { submitPartnerEnquiry } from "@/lib/partner-enquiry.functions";

export const Route = createFileRoute("/living/partners")({
  head: () => ({
    meta: [
      { title: "University partnerships — Accredited student accommodation directory | Grow-Link" },
      {
        name: "description",
        content:
          "Partner with Grow-Link to give your bursary and placement teams a verified, accredited student accommodation directory. Improve retention, reduce admin, and keep students safe.",
      },
      { property: "og:title", content: "University partnerships — Accredited student accommodation directory | Grow-Link" },
      {
        property: "og:description",
        content:
          "Turn accommodation into a student-success advantage. Verified residences, vacancy data, and bursary-ready integrations for universities and student services.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: UniversityPartnersPage,
});

const benefits = [
  {
    icon: GraduationCap,
    title: "Protect bursary investment",
    body:
      "Housing instability is a leading cause of dropout. Connect bursary recipients to accredited, managed residences with verified amenities, lease terms, and support structures — so funding translates into completion.",
  },
  {
    icon: ShieldCheck,
    title: "Safety and compliance, built in",
    body:
      "Every listed residence passes an accreditation scorecard covering security, fire safety, sanitation, and management practice. Students and parents can choose with confidence; your office can stand behind every recommendation.",
  },
  {
    icon: MapPin,
    title: "Placement-ready room data",
    body:
      "Browse by university, campus, distance, room type, and budget. See real-time vacancies, room numbers, bed labels, and accessibility features — so placement officers can match students to suitable beds in minutes, not days.",
  },
  {
    icon: Wallet,
    title: "Bursary-to-landlord payments",
    body:
      "Grow-Link Pay lets funders and universities release accommodation payments directly to verified landlords against invoices and lease dates. Fewer delays, less paperwork, and a clear audit trail for every disbursement.",
  },
  {
    icon: BarChart3,
    title: "Student-living intelligence",
    body:
      "See where your students are concentrated, which residences report maintenance trends, and where vacancy pressure exists. Use the data to plan outreach, negotiate block bookings, and intervene before small issues become withdrawals.",
  },
  {
    icon: HeartHandshake,
    title: "A free institutional partnership",
    body:
      "There is no cost for universities or student services offices to partner, refer students, or embed the directory. We earn through provider subscriptions and placement services — not from your budget.",
  },
];

const workflow = [
  {
    step: "1",
    title: "Verify residences",
    body: "Providers apply, submit documentation, and complete an accreditation scorecard. Your team reviews and approves only those that meet your standards.",
  },
  {
    step: "2",
    title: "Publish the directory",
    body: "Accredited residences appear in a searchable, mobile-friendly directory with photos, amenities, distance from campus, and real-time availability.",
  },
  {
    step: "3",
    title: "Integrate with bursary & placements",
    body: "Feed verified accommodation options into bursary award letters, placement workflows, and student-information systems — reducing back-and-forth between offices.",
  },
  {
    step: "4",
    title: "Track outcomes",
    body: "Monitor occupancy, maintenance turnaround, lease compliance, and student success indicators in one dashboard designed for student services.",
  },
];

function UniversityPartnersPage() {
  return (
    <SiteLayout>
      <section className="gl-public-hero-photo border-b border-border">
        <img
          src="https://images.unsplash.com/photo-1523240795612-9a054b0db644?q=85&w=1800&auto=format&fit=crop"
          alt="University students collaborating on campus"
        />
        <div className="gl-public-hero-photo-copy mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-24">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-ink">For universities & student services</p>
          <h1 className="mt-2 max-w-3xl font-serif text-4xl font-semibold tracking-tight text-primary sm:text-5xl">
            Turn accommodation into a student-success advantage.
          </h1>
          <p className="mt-3 font-serif text-xl text-accent-ink">
            A verified, accredited residence directory for your bursary and placement teams.
          </p>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            Give every student a safe place to live from day one. Grow-Link Student Living connects
            your office to accredited, managed accommodation — with the room-level detail,
            compliance data, and funding integrations you need to improve retention, protect bursary
            spend, and reduce placement admin.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="bg-accent text-accent-foreground hover:bg-accent/90">
              <Link to="/contact">Request a partnership demo <ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/living/residences">Browse the directory</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-ink">Why partner</p>
          <h2 className="mt-2 font-serif text-3xl font-semibold text-primary sm:text-4xl">
            Built for bursaries, placements, and student wellbeing
          </h2>
        </div>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {benefits.map((b) => (
            <Card key={b.title} className="h-full border-border/70">
              <CardContent className="p-6">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/15 text-accent-ink">
                  <b.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-primary">{b.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{b.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="border-y border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent-ink">How it works</p>
            <h2 className="mt-2 font-serif text-3xl font-semibold text-primary sm:text-4xl">
              From verification to student outcome
            </h2>
          </div>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {workflow.map((w) => (
              <div key={w.step} className="relative">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                  {w.step}
                </div>
                <h3 className="mt-4 text-base font-semibold text-primary">{w.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{w.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <h2 className="font-serif text-2xl font-semibold text-primary sm:text-3xl">
          Part of a connected student-success ecosystem
        </h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          The residence directory is not a standalone listing. It feeds into the same platform that
          handles bursary payments, student success monitoring, and career pathways.
        </p>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Card className="border-border/70">
            <CardContent className="p-6">
              <Building2 className="h-6 w-6 text-primary" />
              <h3 className="mt-4 font-semibold text-primary">Grow-Link Student Living</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Accreditation, applications, allocations, maintenance, and asset verification — all tied to a real room and bed.
              </p>
            </CardContent>
          </Card>
          <Card className="border-border/70">
            <CardContent className="p-6">
              <Wallet className="h-6 w-6 text-primary" />
              <h3 className="mt-4 font-semibold text-primary">Grow-Link Pay</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Release accommodation funds to landlords on schedule, with PIN, OTP, and audit-log protection for every payment.
              </p>
            </CardContent>
          </Card>
          <Card className="border-border/70">
            <CardContent className="p-6">
              <Users className="h-6 w-6 text-primary" />
              <h3 className="mt-4 font-semibold text-primary">Grow-Link Thrive</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Identify at-risk students early and route them to advisors before housing stress affects academic performance.
              </p>
            </CardContent>
          </Card>
        </div>
      </section>


      <section id="proposal" className="border-t border-border bg-card">
        <div className="mx-auto grid max-w-5xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.3fr_1fr] lg:py-24">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-primary sm:text-3xl">
              Submit your partnership proposal
            </h2>
            <p className="mt-3 text-sm text-muted-foreground">
              Tell us about your institution and what your bursary or student services team needs.
              A partnerships lead replies within two business days.
            </p>
            <ProposalForm />
          </div>
          <div className="space-y-4 rounded-2xl border border-border bg-secondary/50 p-6 text-sm text-muted-foreground">
            <p className="font-semibold text-foreground">What happens next</p>
            <p>1. We review your student numbers and current accommodation process.</p>
            <p>2. We walk your team through the accredited residence directory on a live call.</p>
            <p>3. We set up your team's accounts and switch your campus on.</p>
          </div>
        </div>
      </section>

      <section className="border-t border-border bg-secondary/60">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-24">
          <div className="rounded-3xl bg-primary p-8 text-primary-foreground sm:p-12">
            <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <h2 className="font-serif text-2xl font-semibold sm:text-3xl">
                  Give your students a verified place to call home
                </h2>
                <p className="mt-3 text-primary-foreground/80">
                  Partner with Grow-Link to launch your accredited residence directory, integrate it
                  with bursary and placement workflows, and start turning housing stability into
                  student success.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Button asChild size="lg" className="bg-accent text-accent-foreground hover:bg-accent/90">
                  <Link to="/contact">Request a demo <ArrowRight className="ml-2 h-4 w-4" /></Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="border-primary-foreground/30 bg-transparent text-primary-foreground hover:bg-card/10 hover:text-primary-foreground"
                >
                  <Link to="/living/list-your-property">Onboard a provider</Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <PillarCrossLinks current="living" />
    </SiteLayout>
  );
}

function ProposalForm() {
  const submit = useServerFn(submitPartnerEnquiry);
  const [sending, setSending] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [startedAt] = useState(() => Date.now());

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const fd = new FormData(formEl);
    setSending(true);
    try {
      const result = await submit({
        data: {
          name: String(fd.get("name") ?? ""),
          email: String(fd.get("email") ?? ""),
          institution: String(fd.get("institution") ?? ""),
          role: String(fd.get("role") ?? ""),
          studentCount: String(fd.get("studentCount") ?? ""),
          message: String(fd.get("message") ?? ""),
          website: String(fd.get("website") ?? ""),
          startedAt,
        },
      });
      formEl.reset();
      setReference(result?.reference ?? null);
      setSent(true);
      toast.success("Thanks — your proposal is with our partnerships team.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div role="status" aria-live="polite" className="mt-6 rounded-lg border border-primary/30 bg-primary/5 p-6">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-semibold">Proposal received</h3>
              <p className="text-sm text-muted-foreground">
                Thank you — your proposal is with our partnerships team.
              </p>
            </div>

            {reference ? (
              <div className="flex flex-wrap items-center gap-3 rounded-md border bg-background px-4 py-3">
                <div>
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">Submission ID</p>
                  <p className="font-mono text-base font-semibold">{reference}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(reference);
                    toast.success("Submission ID copied");
                  }}
                >
                  <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
                  Copy
                </Button>
              </div>
            ) : null}

            <div>
              <p className="text-sm font-medium">What happens next</p>
              <ol className="mt-2 space-y-2 text-sm text-muted-foreground">
                <li>1. Our partnerships team reviews your proposal within two business days.</li>
                <li>2. We email you at the address you provided to set up a short introduction call.</li>
                <li>3. We share an accredited-residence overview for your campuses and agree next steps.</li>
              </ol>
            </div>

            <p className="text-sm text-muted-foreground">
              Need to reach us sooner? Email{" "}
              <a className="underline underline-offset-4" href="mailto:institution@grow-link.co.za">
                institution@grow-link.co.za
              </a>
              {reference ? <> and quote {reference}.</> : "."}
            </p>

            <Button type="button" variant="outline" onClick={() => { setSent(false); setReference(null); }}>
              Send another proposal
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      {/* Honeypot: hidden from people, tempting to bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="pp-website">Website</label>
        <input id="pp-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="pp-name">Your name</Label>
          <Input id="pp-name" name="name" required aria-required="true" autoComplete="name" />
        </div>
        <div>
          <Label htmlFor="pp-email">Work email</Label>
          <Input id="pp-email" name="email" type="email" required aria-required="true" autoComplete="email" />
        </div>
        <div>
          <Label htmlFor="pp-institution">Institution</Label>
          <Input id="pp-institution" name="institution" required aria-required="true" placeholder="e.g. University of Limpopo" />
        </div>
        <div>
          <Label htmlFor="pp-role">Your role</Label>
          <Input id="pp-role" name="role" placeholder="e.g. Bursary officer, Head of student affairs" />
        </div>
        <div>
          <Label htmlFor="pp-students">Students needing housing</Label>
          <Input id="pp-students" name="studentCount" placeholder="e.g. 1 200" />
        </div>
      </div>
      <div>
        <Label htmlFor="pp-message">What do you need from Grow-Link?</Label>
        <Textarea id="pp-message" name="message" rows={5} required aria-required="true" />
      </div>
      <Button type="submit" size="lg" disabled={sending}>
        {sending ? "Sending…" : "Send proposal"}
      </Button>
    </form>
  );
}
