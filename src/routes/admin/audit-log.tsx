import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireAudit } from "@/components/require-audit";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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

export const Route = createFileRoute("/admin/audit-log")({
  head: () => ({
    meta: [{ title: "Access audit log — Grow-Link Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: () => (
    <RequireAudit surface="access">
      <Page />
    </RequireAudit>
  ),
});

type Row = {
  id: string;
  event_type: "denied_view" | "denied_write" | "role_granted" | "role_revoked";
  actor_user_id: string | null;
  actor_email: string | null;
  target_user_id: string | null;
  module: string | null;
  role: string | null;
  path: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};

const EVENT_LABEL: Record<Row["event_type"], string> = {
  denied_view: "Access denied (view)",
  denied_write: "Access denied (write)",
  role_granted: "Role granted",
  role_revoked: "Role revoked",
};

const EVENT_VARIANT: Record<Row["event_type"], "destructive" | "secondary" | "default"> = {
  denied_view: "destructive",
  denied_write: "destructive",
  role_granted: "default",
  role_revoked: "secondary",
};

function Page() {
  const [filter, setFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const q = useQuery({
    queryKey: ["access_audit_log", filter],
    queryFn: async () => {
      let query = supabase
        .from("access_audit_log")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (filter !== "all") query = query.eq("event_type", filter);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return q.data ?? [];
    return (q.data ?? []).filter((r) =>
      [r.actor_email, r.module, r.role, r.path, r.target_user_id]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s)),
    );
  }, [q.data, search]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Access audit log"
        description="Every restricted-access attempt and role change is recorded here."
      />

      <Card className="p-4 shadow-soft">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 gap-2">
            <Input
              placeholder="Search by email, module, role, path…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-md"
            />
            <Select value={filter} onValueChange={setFilter}>
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All events</SelectItem>
                <SelectItem value="denied_view">Denied (view)</SelectItem>
                <SelectItem value="denied_write">Denied (write)</SelectItem>
                <SelectItem value="role_granted">Role granted</SelectItem>
                <SelectItem value="role_revoked">Role revoked</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="text-xs text-muted-foreground">
            {q.isLoading ? "Loading…" : `${rows.length} event${rows.length === 1 ? "" : "s"}`}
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
          <div className="p-10 text-center text-sm text-muted-foreground">No audit events yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-nowrap">When</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Module / role</TableHead>
                  <TableHead>Target user</TableHead>
                  <TableHead>Path</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <Badge variant={EVENT_VARIANT[r.event_type]}>
                        {EVENT_LABEL[r.event_type]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.actor_email ?? <span className="text-muted-foreground">system</span>}
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.module && <span className="mr-2">{r.module}</span>}
                      {r.role && <Badge variant="outline">{r.role}</Badge>}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {r.target_user_id ? r.target_user_id.slice(0, 8) + "…" : "—"}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {r.path ?? "—"}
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
