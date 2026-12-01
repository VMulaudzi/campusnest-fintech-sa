import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SiteLayout } from "@/components/site-layout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ROLE_LABELS, fetchMyRoles, type AppRole } from "@/lib/rbac";
import {
  FilePlus2,
  ClipboardList,
  Wrench,
  FileText,
  GraduationCap,
  Sparkles,
  Coins,
  UserRound,
  Building2,
  BedDouble,
  Users,
  Banknote,
  BarChart3,
  ShieldCheck,
  Receipt,
  LayoutDashboard,
  Briefcase,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ClearTrailButton } from "@/components/clear-trail-button";
import { trackApplyClick } from "@/lib/apply-tracking";

export const Route = createFileRoute("/start")({
  ssr: false,
  beforeLoad: async () => {
    const { data: userRes } = await supabase.auth.getUser();
    const uid = userRes.user?.id;
    if (!uid) throw redirect({ to: "/auth" });
    const { data: profile } = await supabase
      .from("profiles")
      .select("onboarded_at")
      .eq("id", uid)
      .maybeSingle();
    if (!profile?.onboarded_at) throw redirect({ to: "/onboarding" });
  },
  head: () => ({
    meta: [
      { title: "Your Grow-Link home — pick your next action" },
      {
        name: "description",
        content:
          "Role-specific starting point for Grow-Link: apply for accommodation, manage applications, track bursaries, run provider tasks or work in Nexus.",
      },
      { property: "og:title", content: "Your Grow-Link home — pick your next action" },
      {
        property: "og:description",
        content:
          "Jump straight into the tools for your role: housing applications, bursary funding, provider operations and Nexus opportunities.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StartPage,
});

type Action = {
  title: string;
  description: string;
  to: string;
  icon: LucideIcon;
  accent?: boolean;
};

type Section = { heading: string; blurb: string; actions: Action[] };

function useStartContext() {
  return useQuery({
    queryKey: ["start-context"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data: userRes } = await supabase.auth.getUser();
      const user = userRes.user;
      const roles = await fetchMyRoles();
      let studentType: string | null = null;
      let fullName: string | null = null;
      if (user) {
        const [{ data: sp }, { data: prof }] = await Promise.all([
          supabase
            .from("student_profiles")
            .select("student_type")
            .eq("user_id", user.id)
            .maybeSingle(),
          supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
        ]);
        studentType = sp?.student_type ?? null;
        fullName = prof?.full_name ?? null;
      }
      return { roles, studentType, fullName, email: user?.email ?? null };
    },
  });
}

function buildSections(roles: AppRole[], studentType: string | null): Section[] {
  const isSuper = roles.includes("super_admin");
  const has = (...r: AppRole[]) => isSuper || r.some((x) => roles.includes(x));
  const sections: Section[] = [];

  const isStudent = roles.includes("student") || roles.length === 0;
  const resident = studentType !== "public" && studentType !== "graduate";

  if (isStudent) {
    if (resident) {
      sections.push({
        heading: "Student Living",
        blurb: "Your accommodation application, room and day-to-day residence tasks.",
        actions: [
          {
            title: "Apply for accommodation",
            description:
              "Start or continue your housing application with documents and funding details.",
            to: "/portal/housing/apply",
            icon: FilePlus2,
            accent: true,
          },
          {
            title: "My housing",
            description: "Track application status, allocation and lease information.",
            to: "/portal/housing",
            icon: BedDouble,
          },
          {
            title: "Browse residences",
            description: "Explore accredited residences, amenities and availability.",
            to: "/living/residences",
            icon: Building2,
          },
          {
            title: "Log maintenance",
            description: "Report a fault in your room or a common area and follow progress.",
            to: "/portal/maintenance",
            icon: Wrench,
          },
          {
            title: "My reports",
            description: "Download and acknowledge asset verification reports.",
            to: "/portal/reports",
            icon: FileText,
          },
          {
            title: "Bursary & funding",
            description: "See funding status and gap-funding support for your accommodation.",
            to: "/portal/bursary",
            icon: Coins,
          },
        ],
      });
    }
    sections.push({
      heading: "Grow-Link Nexus",
      blurb: "Opportunities, coaching and funding matched to your profile.",
      actions: [
        {
          title: "Opportunity matches",
          description: "Bursaries, internships and graduate jobs matched to your profile.",
          to: "/portal/nexus",
          icon: Sparkles,
          accent: !resident,
        },
        {
          title: "career coach",
          description: "Get guidance on CVs, interviews and next career steps.",
          to: "/portal/nexus/coach",
          icon: GraduationCap,
        },
        {
          title: "Gap funding request",
          description: "Ask for help covering the shortfall on your accommodation fees.",
          to: "/portal/nexus/gap-funding",
          icon: Coins,
        },
        {
          title: "My Nexus profile",
          description: "Upload your CV and keep your matching profile current.",
          to: "/portal/nexus/profile",
          icon: UserRound,
        },
      ],
    });
  }

  if (has("campus_admin", "manager", "university_staff")) {
    sections.push({
      heading: "Manage applications & residences",
      blurb: "Review intake, allocate rooms and keep buildings running.",
      actions: [
        {
          title: "Manage applications",
          description: "Review, approve or reject student housing applications.",
          to: "/admin/applications",
          icon: ClipboardList,
          accent: true,
        },
        {
          title: "Allocations",
          description: "Place approved students into rooms and beds.",
          to: "/admin/allocations",
          icon: BedDouble,
        },
        {
          title: "Accommodations",
          description: "Buildings, rooms, accreditation and capacity.",
          to: "/admin/accommodations",
          icon: Building2,
        },
        {
          title: "Maintenance",
          description: "Assign providers, set due dates and approve completions.",
          to: "/admin/maintenance",
          icon: Wrench,
        },
        {
          title: "Students",
          description: "Student records, verifications and move-outs.",
          to: "/admin/students",
          icon: Users,
        },
        {
          title: "Portfolio dashboard",
          description: "Occupancy, vacancies and activity across the portfolio.",
          to: "/admin/dashboard",
          icon: LayoutDashboard,
        },
      ],
    });
  }

  if (has("finance_officer", "funder")) {
    sections.push({
      heading: "Grow-Link Pay",
      blurb: "Student funding, controlled spending and funder reporting.",
      actions: [
        {
          title: "Manage bursaries",
          description: "Bursary programmes, beneficiaries and awards.",
          to: "/admin/bursaries",
          icon: Banknote,
          accent: true,
        },
        {
          title: "Disbursements",
          description: "Approve and track payments against approved awards.",
          to: "/admin/disbursements",
          icon: Receipt,
        },
        {
          title: "Funder dashboard",
          description: "Monitor spend against approved opportunities.",
          to: "/admin/funder-dashboard",
          icon: BarChart3,
        },
        {
          title: "Ledger",
          description: "Full financial trail for reconciliation.",
          to: "/admin/ledger",
          icon: FileText,
        },
      ],
    });
  }

  if (has("accommodation_provider")) {
    sections.push({
      heading: "Provider access",
      blurb: "Your buildings, rooms, tickets and invoices on Grow-Link.",
      actions: [
        {
          title: "My properties",
          description: "Manage listed buildings, photos and accreditation documents.",
          to: "/admin/accommodations",
          icon: Building2,
          accent: true,
        },
        {
          title: "Rooms & beds",
          description: "Keep room numbers, bed labels and availability up to date.",
          to: "/admin/rooms",
          icon: BedDouble,
        },
        {
          title: "Maintenance tickets",
          description: "Work assigned to you and completion sign-off.",
          to: "/admin/maintenance",
          icon: Wrench,
        },
        {
          title: "Invoices",
          description: "Submit and track invoices for occupied beds.",
          to: "/admin/invoices",
          icon: Receipt,
        },
      ],
    });
  }

  if (has("employer")) {
    sections.push({
      heading: "Employer & recruiter",
      blurb: "Post roles and see how candidates engage with them.",
      actions: [
        {
          title: "My opportunities",
          description: "Create and manage listings shown to matched students.",
          to: "/admin/nexus/opportunities",
          icon: Briefcase,
          accent: true,
        },
        {
          title: "Opportunity analytics",
          description: "Impressions, clicks and application conversion.",
          to: "/admin/opportunity-analytics",
          icon: BarChart3,
        },
      ],
    });
  }

  if (isSuper) {
    sections.push({
      heading: "Administration",
      blurb: "Platform-wide controls.",
      actions: [
        {
          title: "Partner verifications",
          description: "Approve providers and funders requesting portal access.",
          to: "/admin/partner-verifications",
          icon: ShieldCheck,
        },
        {
          title: "Security alerts",
          description: "Permission-change monitoring and audit trail.",
          to: "/admin/security-alerts",
          icon: ShieldCheck,
        },
      ],
    });
  }

  return sections;
}

function ActionCard({ action }: { action: Action }) {
  const Icon = action.icon;
  return (
    <Link
      to={action.to}
      className="group block h-full focus:outline-none"
      onClick={() => {
        if (action.to === "/portal/housing/apply") trackApplyClick("start_hub");
      }}
    >
      <Card
        className={`h-full transition-all group-hover:-translate-y-0.5 group-hover:shadow-lg group-focus-visible:ring-2 group-focus-visible:ring-ring ${
          action.accent ? "border-primary/50 bg-primary/5" : ""
        }`}
      >
        <CardHeader className="space-y-3">
          <span
            className={`inline-flex h-10 w-10 items-center justify-center rounded-lg ${
              action.accent ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
            }`}
          >
            <Icon className="h-5 w-5" />
          </span>
          <CardTitle className="text-base">{action.title}</CardTitle>
          <CardDescription>{action.description}</CardDescription>
        </CardHeader>
      </Card>
    </Link>
  );
}

function StartPage() {
  const { data, isLoading } = useStartContext();
  const roles = data?.roles ?? [];
  const sections = buildSections(roles, data?.studentType ?? null);
  const name = data?.fullName || data?.email?.split("@")[0] || "there";

  return (
    <SiteLayout>
      <div className="container mx-auto max-w-6xl px-4 py-10">
        <header className="mb-8">
          <h1 className="text-3xl font-bold tracking-tight">Welcome back, {name}</h1>
          <p className="mt-2 text-muted-foreground">
            Pick where you want to start. These actions are tailored to your role on Grow-Link.{" "}
            <Link
              to="/settings/preferences"
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Edit your preferences
            </Link>{" "}
            to change your institution, campus or starting page.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            {roles.length === 0 && !isLoading ? (
              <Badge variant="secondary">Student</Badge>
            ) : (
              roles.map((r) => (
                <Badge key={r} variant="secondary">
                  {ROLE_LABELS[r] ?? r}
                </Badge>
              ))
            )}
          </div>

          <div className="mt-4">
            <ClearTrailButton label="Clear trail" variant="ghost" hideWhenEmpty />
          </div>
        </header>

        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Card key={i} className="h-36 animate-pulse bg-muted/40" />
            ))}
          </div>
        ) : (
          <div className="space-y-10">
            {sections.map((section) => (
              <section key={section.heading}>
                <h2 className="text-xl font-semibold">{section.heading}</h2>
                <p className="mb-4 text-sm text-muted-foreground">{section.blurb}</p>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {section.actions.map((a) => (
                    <ActionCard key={a.to + a.title} action={a} />
                  ))}
                </div>
              </section>
            ))}
            {sections.length === 0 && (
              <Card>
                <CardContent className="py-10 text-center text-muted-foreground">
                  No actions are available for your account yet. Please contact your administrator.
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </SiteLayout>
  );
}
