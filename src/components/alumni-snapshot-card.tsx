import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

type Snapshot = {
  graduates: number;
  joined: number;
  toConfirm: number;
  mentors: number;
  partners: number;
  pendingMentorships: number;
};

/**
 * Alumni at a glance for the main dashboards. Without a universityId it counts
 * every alumni record the signed-in user may see (all institutions for Grow-Link
 * admins); with one it is scoped to that institution.
 */
export function AlumniSnapshotCard({ universityId }: { universityId?: string }) {
  const q = useQuery({
    queryKey: ["alumni-snapshot", universityId ?? "all"],
    queryFn: async (): Promise<Snapshot> => {
      const alumni = () => {
        const b = supabase.from("alumni").select("id", { count: "exact", head: true });
        return universityId ? b.eq("university_id", universityId) : b;
      };
      const partners = supabase.from("alumni_partners").select("id", { count: "exact", head: true });
      const mentorships = supabase
        .from("alumni_mentorship_requests")
        .select("id, alumni!inner(university_id)", { count: "exact", head: true })
        .eq("status", "pending");
      const [g, j, c, m, p, r] = await Promise.all([
        alumni(),
        alumni().not("user_id", "is", null),
        alumni().eq("verified", false),
        alumni().eq("open_to_mentor", true).eq("verified", true),
        universityId ? partners.eq("university_id", universityId) : partners,
        universityId ? mentorships.eq("alumni.university_id", universityId) : mentorships,
      ]);
      for (const x of [g, j, c, m, p, r]) if (x.error) throw x.error;
      return {
        graduates: g.count ?? 0,
        joined: j.count ?? 0,
        toConfirm: c.count ?? 0,
        mentors: m.count ?? 0,
        partners: p.count ?? 0,
        pendingMentorships: r.count ?? 0,
      };
    },
  });

  const s = q.data;
  const items: Array<[string, number | undefined]> = [
    ["Graduates on record", s?.graduates],
    ["Joined Grow-Link", s?.joined],
    ["Waiting to be confirmed", s?.toConfirm],
    ["Mentors", s?.mentors],
    ["Partners", s?.partners],
    ["Mentor requests waiting", s?.pendingMentorships],
  ];

  return (
    <Card className="shadow-soft">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <GraduationCap className="h-4 w-4 text-primary" aria-hidden /> Alumni
          </CardTitle>
          <CardDescription>Graduates, partners and mentoring{universityId ? " for this institution" : " across all institutions"}.</CardDescription>
        </div>
        <Button asChild size="sm">
          <Link to="/admin/alumni-office" search={universityId ? { u: universityId } : {}}>Open Alumni Office</Link>
        </Button>
      </CardHeader>
      <CardContent>
        {q.error ? (
          <p className="text-sm text-destructive">{(q.error as Error).message}</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {items.map(([label, value]) => (
              <div key={label} className="rounded-md border bg-muted/30 p-3">
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
                {q.isLoading ? <Skeleton className="mt-1 h-6 w-12" /> : <p className="mt-1 font-serif text-xl font-semibold">{value ?? 0}</p>}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
