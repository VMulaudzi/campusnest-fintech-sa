import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { MetricInfo } from "@/components/opportunity-funnel";
import { Download, Loader2 } from "lucide-react";
import { saveBlob } from "@/lib/download";

export const Route = createFileRoute("/admin/application-funnel")({
  head: () => ({
    meta: [
      { title: "Application funnel by campus & residence — Grow-Link" },
      { name: "description", content: "Compare housing application conversion rates across campuses and accommodations." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="application_funnel">
      <FunnelPage />
    </RequireModule>
  ),
});

type AppRow = {
  status: string;
  academic_year: number | null;
  preferred_campus_id: string | null;
  accommodation_id: string | null;
  preferred_accommodation_id: string | null;
  campus: { id: string; name: string; university: { name: string } | null } | null;
  accommodation: { id: string; name: string } | null;
};

type Segment = {
  key: string;
  label: string;
  sublabel: string;
  submitted: number;
  reviewed: number;
  approved: number;
  allocated: number;
  rejected: number;
  waitlisted: number;
  withdrawn: number;
};

const REVIEWED_STATES = ["under_review", "approved", "rejected", "waitlisted", "room_allocated"];
const APPROVED_STATES = ["approved", "room_allocated"];

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);

function buildSegments(rows: AppRow[], by: "campus" | "accommodation"): Segment[] {
  const map = new Map<string, Segment>();
  for (const r of rows) {
    const key =
      by === "campus"
        ? r.campus?.id ?? "unassigned"
        : r.accommodation?.id ?? "unassigned";
    const label =
      by === "campus" ? r.campus?.name ?? "No campus recorded" : r.accommodation?.name ?? "No residence preference";
    const sublabel = by === "campus" ? r.campus?.university?.name ?? "—" : r.campus?.name ?? "—";
    const seg =
      map.get(key) ??
      ({
        key,
        label,
        sublabel,
        submitted: 0,
        reviewed: 0,
        approved: 0,
        allocated: 0,
        rejected: 0,
        waitlisted: 0,
        withdrawn: 0,
      } satisfies Segment);
    seg.submitted += 1;
    if (REVIEWED_STATES.includes(r.status)) seg.reviewed += 1;
    if (APPROVED_STATES.includes(r.status)) seg.approved += 1;
    if (r.status === "room_allocated") seg.allocated += 1;
    if (r.status === "rejected") seg.rejected += 1;
    if (r.status === "waitlisted") seg.waitlisted += 1;
    if (r.status === "withdrawn") seg.withdrawn += 1;
    map.set(key, seg);
  }
  return [...map.values()].sort((a, b) => b.submitted - a.submitted);
}

function Bar({ value, total }: { value: number; total: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full bg-primary" style={{ width: `${total > 0 ? (value / total) * 100 : 0}%` }} />
    </div>
  );
}

function FunnelPage() {
  const [by, setBy] = useState<"campus" | "accommodation">("campus");
  const [year, setYear] = useState<string>("all");
  const [universityId, setUniversityId] = useState<string>("all");

  const unis = useQuery({
    queryKey: ["funnel-universities"],
    queryFn: async () => (await supabase.from("universities").select("id, name").order("name")).data ?? [],
  });

  const apps = useQuery({
    queryKey: ["application-funnel"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("applications")
        .select(
          "status, academic_year, preferred_campus_id, accommodation_id, preferred_accommodation_id, campus:campuses!applications_preferred_campus_id_fkey(id, name, university:universities(id, name)), accommodation:accommodations!applications_accommodation_id_fkey(id, name)",
        )
        .limit(5000);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as (AppRow & { campus: { university: { id: string; name: string } | null } | null })[];
    },
  });

  const years = useMemo(() => {
    const set = new Set<number>();
    for (const a of apps.data ?? []) if (a.academic_year) set.add(a.academic_year);
    return [...set].sort((a, b) => b - a);
  }, [apps.data]);

  const filtered = useMemo(() => {
    return (apps.data ?? []).filter((a) => {
      if (year !== "all" && String(a.academic_year) !== year) return false;
      if (universityId !== "all") {
        const uni = (a.campus as { university?: { id?: string } | null } | null)?.university;
        if (uni?.id !== universityId) return false;
      }
      return true;
    });
  }, [apps.data, year, universityId]);

  const segments = useMemo(() => buildSegments(filtered as AppRow[], by), [filtered, by]);

  const totals = useMemo(
    () =>
      segments.reduce(
        (acc, s) => ({
          submitted: acc.submitted + s.submitted,
          reviewed: acc.reviewed + s.reviewed,
          approved: acc.approved + s.approved,
          allocated: acc.allocated + s.allocated,
        }),
        { submitted: 0, reviewed: 0, approved: 0, allocated: 0 },
      ),
    [segments],
  );

  const exportCsv = () => {
    const header = [
      by === "campus" ? "Campus" : "Residence",
      by === "campus" ? "University" : "Campus",
      "Submitted",
      "Reviewed",
      "Approved",
      "Allocated",
      "Review rate %",
      "Approval rate %",
      "Placement rate %",
      "Rejected",
      "Waitlisted",
      "Withdrawn",
    ];
    const lines = segments.map((s) => [
      s.label,
      s.sublabel,
      s.submitted,
      s.reviewed,
      s.approved,
      s.allocated,
      pct(s.reviewed, s.submitted),
      pct(s.approved, s.submitted),
      pct(s.allocated, s.submitted),
      s.rejected,
      s.waitlisted,
      s.withdrawn,
    ]);
    const csv = [header, ...lines]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    saveBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `application-funnel-by-${by}.csv`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Application funnel"
        description="Compare submitted → reviewed → approved → allocated conversion across campuses and residences."
      />

      <div className="flex flex-wrap items-center gap-3">
        <Select value={by} onValueChange={(v) => setBy(v as "campus" | "accommodation")}>
          <SelectTrigger className="w-[210px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="campus">Segment by campus</SelectItem>
            <SelectItem value="accommodation">Segment by residence</SelectItem>
          </SelectContent>
        </Select>
        <Select value={universityId} onValueChange={setUniversityId}>
          <SelectTrigger className="w-[220px]"><SelectValue placeholder="All universities" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All universities</SelectItem>
            {(unis.data ?? []).map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={year} onValueChange={setYear}>
          <SelectTrigger className="w-[170px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All academic years</SelectItem>
            {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={exportCsv} disabled={segments.length === 0}>
          <Download className="mr-1.5 h-4 w-4" /> Export CSV
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Submitted", value: totals.submitted, help: "Every application captured for the selected filters." },
          { label: "Reviewed", value: totals.reviewed, help: "Applications that moved beyond the submitted stage." },
          { label: "Approved", value: totals.approved, help: "Approved applications, including those already placed." },
          { label: "Allocated", value: totals.allocated, help: "Applications that ended in a room allocation." },
        ].map((k) => (
          <Card key={k.label}>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5">
                {k.label} <MetricInfo text={k.help} label={k.label} />
              </CardDescription>
              <CardTitle className="text-2xl">{k.value}</CardTitle>
            </CardHeader>
            <CardContent>
              <Bar value={k.value} total={totals.submitted} />
              <p className="mt-2 text-xs text-muted-foreground">
                {pct(k.value, totals.submitted)}% of submitted
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Conversion by {by === "campus" ? "campus" : "residence"}
          </CardTitle>
          <CardDescription>
            Placement rate is allocations ÷ submitted applications — the clearest way to compare locations.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {apps.isLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading applications…
            </div>
          ) : segments.length === 0 ? (
            <p className="py-8 text-sm text-muted-foreground">No applications match these filters yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{by === "campus" ? "Campus" : "Residence"}</TableHead>
                  <TableHead className="text-right">Submitted</TableHead>
                  <TableHead className="text-right">Reviewed</TableHead>
                  <TableHead className="text-right">Approved</TableHead>
                  <TableHead className="text-right">Allocated</TableHead>
                  <TableHead className="text-right">Placement rate</TableHead>
                  <TableHead className="text-right">Drop-off</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {segments.map((s) => {
                  const placement = pct(s.allocated, s.submitted);
                  return (
                    <TableRow key={s.key}>
                      <TableCell>
                        <div className="font-medium">{s.label}</div>
                        <div className="text-xs text-muted-foreground">{s.sublabel}</div>
                      </TableCell>
                      <TableCell className="text-right">{s.submitted}</TableCell>
                      <TableCell className="text-right">
                        {s.reviewed}
                        <span className="ml-1 text-xs text-muted-foreground">({pct(s.reviewed, s.submitted)}%)</span>
                      </TableCell>
                      <TableCell className="text-right">
                        {s.approved}
                        <span className="ml-1 text-xs text-muted-foreground">({pct(s.approved, s.submitted)}%)</span>
                      </TableCell>
                      <TableCell className="text-right">{s.allocated}</TableCell>
                      <TableCell className="text-right">
                        <Badge variant={placement >= 50 ? "default" : placement >= 20 ? "secondary" : "outline"}>
                          {placement}%
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">
                        {s.rejected} rejected · {s.waitlisted} waitlisted · {s.withdrawn} withdrawn
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
