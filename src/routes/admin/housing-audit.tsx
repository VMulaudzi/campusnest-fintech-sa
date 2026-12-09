import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireAudit, MaskedAuditNotice } from "@/components/require-audit";
import { useAuditClearance, maskField } from "@/lib/audit-visibility";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Download, RefreshCw } from "lucide-react";
import { saveBlob } from "@/lib/download";

export const Route = createFileRoute("/admin/housing-audit")({
  head: () => ({
    meta: [
      { title: "Student Housing audit trail — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Every application status change and room allocation with timestamp and admin user.",
      },
      { property: "og:title", content: "Student Housing audit trail — Grow-Link Admin" },
      {
        property: "og:description",
        content: "Application status changes and room allocations with timestamp and admin user.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireAudit surface="housing">
      <Page />
    </RequireAudit>
  ),
});

type Entry = {
  id: string;
  kind: "application" | "allocation";
  created_at: string;
  action: string;
  summary: string;
  student: string;
  actor: string | null;
  refId: string | null;
};

const KIND_LABEL: Record<Entry["kind"], string> = {
  application: "Application status",
  allocation: "Room allocation",
};

function labelStatus(s: string | null) {
  return s ? s.replace(/_/g, " ") : "—";
}

function Page() {
  const { clearance, isMasked } = useAuditClearance("housing");
  const [kind, setKind] = useState<"all" | "application" | "allocation">("all");
  const [search, setSearch] = useState("");

  const q = useQuery({
    queryKey: ["housing-audit"],
    queryFn: async () => {
      const [apps, allocs] = await Promise.all([
        supabase
          .from("application_events")
          .select(
            "id, application_id, from_status, to_status, note, reason_code, actor_email, created_at, applications!application_events_application_id_fkey(student_id, students(first_name, last_name))",
          )
          .order("created_at", { ascending: false })
          .limit(500),
        supabase
          .from("allocation_events")
          .select(
            "id, allocation_id, action, summary, from_status, to_status, actor_email, created_at, students(first_name, last_name)",
          )
          .order("created_at", { ascending: false })
          .limit(500),
      ]);
      if (apps.error) throw apps.error;
      if (allocs.error) throw allocs.error;

      const nameOf = (
        s: { first_name?: string | null; last_name?: string | null } | null | undefined,
      ) => (s ? [s.first_name, s.last_name].filter(Boolean).join(" ") : "");

      const appRows: Entry[] = (apps.data ?? []).map((r) => {
        const app = r.applications as unknown as {
          students?: { first_name: string; last_name: string } | null;
        } | null;
        return {
          id: `app-${r.id}`,
          kind: "application" as const,
          created_at: r.created_at,
          action: r.from_status ? "status_changed" : "created",
          summary:
            (r.from_status
              ? `${labelStatus(r.from_status)} → ${labelStatus(r.to_status)}`
              : `Application created (${labelStatus(r.to_status)})`) +
            (r.reason_code ? ` · ${r.reason_code.replace(/_/g, " ")}` : "") +
            (r.note ? ` — ${r.note}` : ""),
          student: nameOf(app?.students) || "—",
          actor: r.actor_email,
          refId: r.application_id,
        };
      });

      const allocRows: Entry[] = (allocs.data ?? []).map((r) => ({
        id: `alloc-${r.id}`,
        kind: "allocation" as const,
        created_at: r.created_at,
        action: r.action,
        summary: r.summary ?? labelStatus(r.to_status),
        student:
          nameOf(r.students as unknown as { first_name: string; last_name: string } | null) || "—",
        actor: r.actor_email,
        refId: r.allocation_id,
      }));

      return [...appRows, ...allocRows].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
    },
  });

  const visible = useMemo(
    () =>
      (q.data ?? []).map((r) => ({
        ...r,
        student: maskField(clearance, "name", r.student) ?? "—",
        actor: maskField(clearance, "email", r.actor),
        summary: maskField(clearance, "text", r.summary) ?? "",
        refId: maskField(clearance, "id", r.refId),
      })),
    [q.data, clearance],
  );

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return visible.filter((r) => {
      if (kind !== "all" && r.kind !== kind) return false;
      if (!s) return true;
      return [r.student, r.actor, r.summary, r.action]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s));
    });
  }, [visible, kind, search]);

  function exportCsv() {
    const header = ["Timestamp", "Type", "Action", "Student", "Details", "Admin user"];
    const lines = rows.map((r) => [
      new Date(r.created_at).toISOString(),
      KIND_LABEL[r.kind],
      r.action.replace(/_/g, " "),
      r.student,
      r.summary,
      r.actor ?? "system",
    ]);
    const csv = [header, ...lines]
      .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    saveBlob(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      `housing-audit-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Housing audit trail"
        description="Every application status change and room allocation, with the exact time and the admin who made it."
      />

      {isMasked && <MaskedAuditNotice />}

      <Card className="p-4 shadow-soft">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap gap-2">
            <Input
              placeholder="Search student, admin email, detail…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-sm"
            />
            <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
              <SelectTrigger className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All activity</SelectItem>
                <SelectItem value="application">Application status</SelectItem>
                <SelectItem value="allocation">Room allocation</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {q.isLoading ? "Loading…" : `${rows.length} entr${rows.length === 1 ? "y" : "ies"}`}
            </span>
            <Button variant="outline" size="sm" onClick={() => q.refetch()}>
              <RefreshCw className="mr-2 h-4 w-4" /> Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={rows.length === 0}>
              <Download className="mr-2 h-4 w-4" /> CSV
            </Button>
          </div>
        </div>
      </Card>

      <Card className="shadow-soft">
        {q.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            No housing audit entries yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-nowrap">When</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Details</TableHead>
                  <TableHead>Admin user</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.kind === "allocation" ? "default" : "secondary"}>
                        {KIND_LABEL[r.kind]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm capitalize">
                      {r.action.replace(/_/g, " ")}
                    </TableCell>
                    <TableCell className="text-sm">{r.student}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{r.summary}</TableCell>
                    <TableCell className="text-sm">
                      {r.actor ?? <span className="text-muted-foreground">system</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}
