import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StepTrail, type Step } from "@/components/job-status-timeline";
import {
  FileText,
  GraduationCap,
  KeyRound,
  ListChecks,
  ShieldAlert,
  Upload,
} from "lucide-react";

export const Route = createFileRoute("/admin/student-onboarding")({
  head: () => ({
    meta: [{ title: "Student Onboarding Portal — Grow-Link Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

type AppRow = {
  id: string;
  applicant_full_name: string | null;
  status: string;
  created_at: string;
  approved_at: string | null;
  allocated_at: string | null;
};

const STEPS = [
  { to: "/admin/bulk-import", label: "1 · Bulk import (Excel)", icon: Upload, blurb: "Load a residence's student list in one go." },
  { to: "/admin/students", label: "2 · Resident students", icon: GraduationCap, blurb: "Every student on record, with their contact details." },
  { to: "/admin/applications", label: "3 · Student Housing applications", icon: FileText, blurb: "Review, request documents, approve or decline." },
  { to: "/admin/allocations", label: "4 · Allocations", icon: KeyRound, blurb: "Place approved students in a room and bed." },
  { to: "/admin/allocation-conflicts", label: "5 · Placement conflicts", icon: ShieldAlert, blurb: "Double bookings and clashes to resolve." },
  { to: "/admin/bulk-accounts", label: "6 · Bulk sign-in accounts", icon: KeyRound, blurb: "Create student logins in bulk." },
  { to: "/admin/bulk-verification", label: "7 · Bulk asset verification", icon: ListChecks, blurb: "Intake condition reports at move-in." },
] as const;

function Page() {
  const counts = useQuery({
    queryKey: ["onboarding-counts"],
    queryFn: async () => {
      const head = { count: "exact" as const, head: true };
      const [students, submitted, review, approved, allocated, conflicts, verifications] = await Promise.all([
        supabase.from("students").select("id", head),
        supabase.from("applications").select("id", head).eq("status", "submitted"),
        supabase.from("applications").select("id", head).eq("status", "under_review"),
        supabase.from("applications").select("id", head).eq("status", "approved"),
        supabase.from("allocations").select("id", head).eq("status", "active"),
        supabase.from("allocation_conflicts").select("id", head),
        supabase.from("asset_verifications").select("id", head),
      ]);
      return {
        students: students.count ?? 0,
        submitted: submitted.count ?? 0,
        review: review.count ?? 0,
        approved: approved.count ?? 0,
        allocated: allocated.count ?? 0,
        conflicts: conflicts.count ?? 0,
        verifications: verifications.count ?? 0,
      };
    },
  });

  const recent = useQuery({
    queryKey: ["onboarding-recent-applications"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("applications")
        .select("id, applicant_full_name, status, created_at, approved_at, allocated_at")
        .order("created_at", { ascending: false })
        .limit(8);
      if (error) throw error;
      return (data ?? []) as AppRow[];
    },
  });

  const c = counts.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Onboarding Portal"
        description="The whole journey in one place: import students, take applications, approve them, place them in a room and sign off their intake condition report."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Students on record" value={c?.students} />
        <Stat label="Applications awaiting a decision" value={(c?.submitted ?? 0) + (c?.review ?? 0)} />
        <Stat label="Approved, awaiting a room" value={c?.approved} />
        <Stat label="Students placed" value={c?.allocated} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>The onboarding steps</CardTitle>
          <CardDescription>Work through these in order for each intake.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {STEPS.map((s) => (
            <Link
              key={s.to}
              to={s.to}
              className="flex items-start gap-3 rounded-md border border-border p-3 transition-colors hover:border-primary/60 hover:bg-accent"
            >
              <s.icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{s.label}</span>
                <span className="block text-xs text-muted-foreground">{s.blurb}</span>
              </span>
            </Link>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>Latest applications</CardTitle>
            <CardDescription>Where each student sits in the onboarding process.</CardDescription>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/admin/applications">Open applications</Link>
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {recent.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (recent.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No applications yet.</p>
          ) : (
            (recent.data ?? []).map((a) => (
              <div key={a.id} className="rounded-md border border-border p-3">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="font-medium">{a.applicant_full_name ?? "Unnamed applicant"}</span>
                  <Badge variant="outline" className="capitalize">{a.status.replaceAll("_", " ")}</Badge>
                </div>
                <ApplicationProgress app={a} />
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Applied → documents & review → decision → room allocated → moved in. */
function ApplicationProgress({ app }: { app: AppRow }) {
  const fmt = (v: string | null) => (v ? new Date(v).toLocaleString("en-ZA") : null);
  const reviewing = ["under_review", "approved", "room_allocated"].includes(app.status);
  const declined = app.status === "rejected" || app.status === "withdrawn";
  const steps: Step[] = [
    { key: "applied", label: "Application received", at: fmt(app.created_at) },
    {
      key: "review",
      label: "Under review",
      at: reviewing ? fmt(app.approved_at ?? app.created_at) : null,
      note: app.status === "waitlisted" ? "Waitlisted" : declined ? "Not proceeding" : null,
    },
    { key: "approved", label: "Approved", at: fmt(app.approved_at) },
    { key: "allocated", label: "Room allocated", at: fmt(app.allocated_at) },
  ];
  return <StepTrail steps={steps} />;
}

function Stat({ label, value }: { label: string; value: number | undefined }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-semibold">{value ?? "—"}</p>
      </CardContent>
    </Card>
  );
}
