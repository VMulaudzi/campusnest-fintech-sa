import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpen,
  BriefcaseBusiness,
  ClipboardList,
  HeartPulse,
  MonitorSmartphone,
  Users,
} from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const Route = createFileRoute("/admin/thrive")({
  head: () => ({
    meta: [
      { title: "Grow-Link Thrive — Student success programme" },
      {
        name: "description",
        content:
          "Grow-Link Thrive keeps bursary recipients academically, financially and emotionally supported from onboarding to graduation.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

export const THRIVE_PILLARS = [
  {
    icon: BookOpen,
    title: "Academic success",
    points: [
      "Quarterly academic reviews",
      "Semester performance analysis",
      "Early identification of at-risk students",
      "Academic recovery plans",
      "Study skills coaching",
      "Tutor referrals",
    ],
  },
  {
    icon: Users,
    title: "Student success visits",
    points: [
      "Quarterly campus or accommodation visits",
      "One-on-one student engagements",
      "Welfare and wellbeing assessments",
      "Parent/guardian engagement where appropriate",
      "Progress reports for bursary sponsors",
    ],
  },
  {
    icon: ClipboardList,
    title: "Case management",
    points: [
      "Dedicated Student Success Advisor",
      "Individual Success Plans",
      "Monthly follow-ups for at-risk students",
      "Intervention tracking",
    ],
  },
  {
    icon: HeartPulse,
    title: "Wellness support",
    points: [
      "Mental health referrals",
      "Stress management workshops",
      "Financial literacy",
      "Time management coaching",
      "Life skills development",
    ],
  },
  {
    icon: MonitorSmartphone,
    title: "Digital monitoring",
    points: [
      "Academic progress dashboard",
      "Attendance and engagement tracking",
      "Risk alerts",
      "Student check-ins",
      "Intervention history",
      "Sponsor reporting",
    ],
  },
];

export const THRIVE_CYCLE = [
  { q: "Q1", activities: "Student onboarding, baseline assessment, academic planning" },
  { q: "Q2", activities: "First academic review, campus visit, intervention plans" },
  {
    q: "Q3",
    activities: "Mid-year performance review, wellness assessment, career readiness activities",
  },
  { q: "Q4", activities: "Final examinations support, graduation planning, sponsor reporting" },
];

export const THRIVE_RISK = [
  {
    band: "Green",
    tone: "bg-primary/10 text-primary",
    detail: "Performing well; routine monitoring.",
  },
  {
    band: "Amber",
    tone: "bg-accent/20 text-accent-ink",
    detail: "Early warning signs; additional coaching and targeted support.",
  },
  {
    band: "Red",
    tone: "bg-destructive/10 text-destructive",
    detail: "Intensive intervention, academic recovery plan and frequent follow-ups.",
  },
];

export const THRIVE_KPIS = [
  "Semester pass rate",
  "Retention rate",
  "Graduation rate",
  "Student engagement score",
  "Intervention success rate",
  "Sponsor satisfaction",
  "Employment or postgraduate placement after graduation",
];

function Page() {
  return (
    <div>
      <PageHeader
        title="Grow-Link Thrive"
        description="Empowering students to thrive, graduate, and lead."
        actions={
          <Button asChild>
            <Link to="/admin/support-programme">
              Open student programmes <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        }
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="font-serif">Programme purpose</CardTitle>
          <CardDescription>
            Grow-Link Thrive is a structured student success programme that ensures bursary
            recipients remain academically, financially, emotionally and socially supported
            throughout their university journey — improving retention, progression and graduation
            rates.
          </CardDescription>
        </CardHeader>
      </Card>

      <h2 className="mb-3 font-serif text-lg font-semibold">Programme pillars</h2>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {THRIVE_PILLARS.map((p) => (
          <Card key={p.title}>
            <CardHeader className="pb-3">
              <div className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary">
                <p.icon className="h-5 w-5" />
              </div>
              <CardTitle className="mt-2 text-base">{p.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="list-inside list-disc space-y-1 text-sm text-muted-foreground">
                {p.points.map((pt) => (
                  <li key={pt}>{pt}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-base">Quarterly student success cycle</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-20">Quarter</TableHead>
                  <TableHead>Activities</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {THRIVE_CYCLE.map((c) => (
                  <TableRow key={c.q}>
                    <TableCell className="font-medium">{c.q}</TableCell>
                    <TableCell className="text-muted-foreground">{c.activities}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-base">Student risk categories</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {THRIVE_RISK.map((r) => (
                <div key={r.band} className="flex items-start gap-3">
                  <Badge className={`${r.tone} border-0`}>{r.band}</Badge>
                  <p className="text-sm text-muted-foreground">{r.detail}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-base">Key performance indicators</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="grid list-inside list-disc gap-1 text-sm text-muted-foreground sm:grid-cols-2">
                {THRIVE_KPIS.map((k) => (
                  <li key={k}>{k}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="mt-8">
        <CardHeader>
          <div className="flex items-center gap-2">
            <BriefcaseBusiness className="h-5 w-5 text-primary" />
            <CardTitle className="font-serif text-base">Value proposition</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Grow-Link Thrive turns bursary funding into measurable student success by combining
          data-driven academic monitoring, proactive interventions, structured campus engagement,
          wellness support and career preparation — helping students not only access higher
          education, but complete it and move into meaningful careers. It sits alongside Grow-Link
          Student Living, Grow-Link Pay and Grow-Link Nexus as the fourth pillar of an end-to-end
          student success platform.
        </CardContent>
      </Card>
    </div>
  );
}
