import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Brain, Compass, LifeBuoy, Users } from "lucide-react";

export const Route = createFileRoute("/admin/nexus/")({
  head: () => ({
    meta: [{ title: "Grow-Link Nexus — Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

function Page() {
  const { data: stats } = useQuery({
    queryKey: ["nexus-admin-overview"],
    queryFn: async () => {
      const [opps, matches, gap, students] = await Promise.all([
        supabase
          .from("opportunities")
          .select("id", { count: "exact", head: true })
          .eq("is_active", true),
        supabase
          .from("opportunity_matches")
          .select("id", { count: "exact", head: true })
          .gte("score", 85),
        supabase
          .from("gap_funding_requests")
          .select("id", { count: "exact", head: true })
          .eq("status", "submitted"),
        supabase.from("student_profiles").select("id", { count: "exact", head: true }),
      ]);
      return {
        activeOpps: opps.count ?? 0,
        strongMatches: matches.count ?? 0,
        pendingGap: gap.count ?? 0,
        students: students.count ?? 0,
      };
    },
  });

  return (
    <div>
      <PageHeader
        title="Grow-Link Nexus"
        description="smart student opportunity hub — bursaries, internships, graduate jobs, coach, and gap funding."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active opportunities" value={stats?.activeOpps ?? "—"} icon={Compass} />
        <StatCard label="Strong matches (≥85%)" value={stats?.strongMatches ?? "—"} icon={Brain} />
        <StatCard label="Gap-funding queue" value={stats?.pendingGap ?? "—"} icon={LifeBuoy} />
        <StatCard label="Student profiles" value={stats?.students ?? "—"} icon={Users} />
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif">Manage opportunities</CardTitle>
            <CardDescription>
              Post bursaries, internships, graduate programmes and jobs.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/admin/nexus/opportunities">Open catalogue</Link>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="font-serif">Gap funding requests</CardTitle>
            <CardDescription>
              Review student requests to top up NSFAS accommodation shortfalls.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/admin/nexus/gap-funding">Open review queue</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number | string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className="grid h-10 w-10 place-items-center rounded-md bg-primary/10 text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <div className="text-2xl font-semibold">{value}</div>
          <div className="text-xs text-muted-foreground">{label}</div>
        </div>
      </CardContent>
    </Card>
  );
}
