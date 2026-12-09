import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireAudit } from "@/components/require-audit";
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
import { Download, Eye, ShieldAlert } from "lucide-react";
import { saveBlob } from "@/lib/download";

export const Route = createFileRoute("/admin/photo-audit")({
  head: () => ({
    meta: [
      { title: "Residence photo access log — Grow-Link Admin" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireAudit surface="access">
      <Page />
    </RequireAudit>
  ),
});

type Row = {
  id: string;
  event_type: string;
  actor_user_id: string | null;
  actor_email: string | null;
  module: string | null;
  path: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};

const SCOPES = {
  all: {
    label: "Photo access + denials",
    types: ["photo_viewed", "photo_denied", "denied_view", "denied_write"],
  },
  photo_viewed: { label: "Photo views", types: ["photo_viewed"] },
  photo_denied: { label: "Photo denials", types: ["photo_denied"] },
  denied: { label: "Denied sensitive endpoints", types: ["denied_view", "denied_write"] },
} as const;

type ScopeKey = keyof typeof SCOPES;

const LABEL: Record<string, string> = {
  photo_viewed: "Photo viewed",
  photo_denied: "Photo denied",
  denied_view: "Endpoint denied (view)",
  denied_write: "Endpoint denied (write)",
};

function detail(r: Row, key: string): string {
  const v = r.details?.[key];
  return v == null ? "" : String(v);
}

function Page() {
  const [scope, setScope] = useState<ScopeKey>("all");
  const [search, setSearch] = useState("");

  const q = useQuery({
    queryKey: ["photo-access-audit", scope],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("access_audit_log")
        .select("*")
        .in("event_type", [...SCOPES[scope].types])
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    const all = q.data ?? [];
    if (!s) return all;
    return all.filter((r) =>
      [r.actor_email, r.module, r.path, detail(r, "accommodation_name"), detail(r, "reason")]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s)),
    );
  }, [q.data, search]);

  const stats = useMemo(() => {
    const all = q.data ?? [];
    return {
      views: all.filter((r) => r.event_type === "photo_viewed").length,
      photoDenied: all.filter((r) => r.event_type === "photo_denied").length,
      endpointDenied: all.filter((r) => r.event_type.startsWith("denied_")).length,
    };
  }, [q.data]);

  const exportCsv = () => {
    const head = ["When", "Event", "Actor", "Residence", "Module", "Path", "Photos", "Reason"];
    const body = rows.map((r) => [
      new Date(r.created_at).toISOString(),
      LABEL[r.event_type] ?? r.event_type,
      r.actor_email ?? (r.actor_user_id ? r.actor_user_id : "Guest"),
      detail(r, "accommodation_name"),
      r.module ?? "",
      r.path ?? "",
      detail(r, "photo_count"),
      detail(r, "reason"),
    ]);
    const csv = [head, ...body]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    saveBlob(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      `residence-photo-access-${Date.now()}.csv`,
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Residence photo access log"
        description="Who opened residence photos, plus every denied attempt on photo storage and other sensitive endpoints."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4 shadow-soft">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Eye className="h-4 w-4" /> Photo views
          </div>
          <div className="mt-1 text-2xl font-semibold">{stats.views}</div>
        </Card>
        <Card className="p-4 shadow-soft">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <ShieldAlert className="h-4 w-4" /> Photo denials
          </div>
          <div className="mt-1 text-2xl font-semibold">{stats.photoDenied}</div>
        </Card>
        <Card className="p-4 shadow-soft">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <ShieldAlert className="h-4 w-4" /> Endpoint denials
          </div>
          <div className="mt-1 text-2xl font-semibold">{stats.endpointDenied}</div>
        </Card>
      </div>

      <Card className="p-4 shadow-soft">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 gap-2">
            <Input
              placeholder="Search by actor, residence, module, path…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-md"
            />
            <Select value={scope} onValueChange={(v) => setScope(v as ScopeKey)}>
              <SelectTrigger className="w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(SCOPES) as ScopeKey[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {SCOPES[k].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">
              {q.isLoading ? "Loading…" : `${rows.length} event${rows.length === 1 ? "" : "s"}`}
            </span>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={rows.length === 0}>
              <Download className="mr-2 h-4 w-4" /> Export CSV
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
            No photo access events recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-nowrap">When</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Residence</TableHead>
                  <TableHead>Photos</TableHead>
                  <TableHead>Path</TableHead>
                  <TableHead>Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={r.event_type === "photo_viewed" ? "secondary" : "destructive"}
                      >
                        {LABEL[r.event_type] ?? r.event_type}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.actor_email ?? (r.actor_user_id ? r.actor_user_id.slice(0, 8) : "Guest")}
                    </TableCell>
                    <TableCell className="text-sm">
                      {detail(r, "accommodation_name") || (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">{detail(r, "photo_count") || "—"}</TableCell>
                    <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground">
                      {r.path ?? r.module ?? "—"}
                    </TableCell>
                    <TableCell className="max-w-[260px] truncate text-xs text-muted-foreground">
                      {detail(r, "reason") || "—"}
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
