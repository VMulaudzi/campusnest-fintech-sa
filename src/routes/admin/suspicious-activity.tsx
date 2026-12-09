import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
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

export const Route = createFileRoute("/admin/suspicious-activity")({
  head: () => ({
    meta: [
      { title: "Suspicious request alerts — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Real-time alerts for denied protected routines, unauthorised search requests and repeated permission failures across Grow-Link.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="audit_log">
      <Page />
    </RequireModule>
  ),
});

type Alert = {
  id: string;
  event_type: string;
  severity: "info" | "warning" | "critical";
  surface: string;
  path: string | null;
  error_code: string | null;
  error_message: string | null;
  actor_user_id: string | null;
  actor_email: string | null;
  actor_roles: string[] | null;
  request_count: number;
  acknowledged_at: string | null;
  last_seen_at: string;
  created_at: string;
};

const EVENT_LABEL: Record<string, string> = {
  definer_function_denied: "Protected routine denied",
  search_permission_denied: "Search denied",
  repeated_access_denied: "Access denied (view)",
  privileged_write_denied: "Privileged write denied",
  other: "Other",
};

function Page() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("open");
  const [search, setSearch] = useState("");

  const q = useQuery({
    queryKey: ["suspicious_request_alerts", filter],
    queryFn: async () => {
      let query = supabase
        .from("suspicious_request_alerts" as never)
        .select("*")
        .order("last_seen_at", { ascending: false })
        .limit(500);
      if (filter === "open") query = query.is("acknowledged_at", null);
      if (filter === "critical") query = query.eq("severity", "critical");
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as Alert[];
    },
    refetchInterval: 30_000,
  });

  const ack = useMutation({
    mutationFn: async (id: string) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("suspicious_request_alerts" as never)
        .update({
          acknowledged_at: new Date().toISOString(),
          acknowledged_by: auth.user?.id ?? null,
        } as never)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Alert reviewed");
      qc.invalidateQueries({ queryKey: ["suspicious_request_alerts"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return q.data ?? [];
    return (q.data ?? []).filter((r) =>
      [r.surface, r.path, r.actor_email, r.error_code, r.error_message, r.event_type]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s)),
    );
  }, [q.data, search]);

  const openCritical = (q.data ?? []).filter(
    (r) => r.severity === "critical" && !r.acknowledged_at,
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suspicious request alerts"
        description="Denied calls to protected database routines, unauthorised search requests and repeated permission failures are captured here and pushed to super admins instantly."
      />

      {openCritical > 0 && (
        <Card className="border-destructive/40 bg-destructive/5 p-4 text-sm shadow-soft">
          <strong className="text-destructive">{openCritical}</strong> critical alert
          {openCritical === 1 ? "" : "s"} awaiting review.
        </Card>
      )}

      <Card className="p-4 shadow-soft">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 gap-2">
            <Input
              placeholder="Search by surface, path, actor, error…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-md"
            />
            <Select value={filter} onValueChange={setFilter}>
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="open">Unreviewed</SelectItem>
                <SelectItem value="critical">Critical only</SelectItem>
                <SelectItem value="all">All alerts</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="text-xs text-muted-foreground">
            {q.isLoading ? "Loading…" : `${rows.length} alert${rows.length === 1 ? "" : "s"}`}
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
            No suspicious requests recorded.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-nowrap">Last seen</TableHead>
                  <TableHead>Alert</TableHead>
                  <TableHead>Surface</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Hits</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {new Date(r.last_seen_at).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.severity === "critical" ? "destructive" : "secondary"}>
                        {EVENT_LABEL[r.event_type] ?? r.event_type}
                      </Badge>
                      {r.error_code && (
                        <div className="mt-1 font-mono text-[11px] text-muted-foreground">
                          {r.error_code}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {r.surface}
                      {r.path && <div className="text-muted-foreground">{r.path}</div>}
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.actor_email ?? <span className="text-muted-foreground">anonymous</span>}
                      {r.actor_roles && r.actor_roles.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {r.actor_roles.map((role) => (
                            <Badge key={role} variant="outline" className="text-[10px]">
                              {role}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-sm font-medium">{r.request_count}</TableCell>
                    <TableCell>
                      {r.acknowledged_at ? (
                        <Badge variant="outline">Reviewed</Badge>
                      ) : (
                        <Badge>Needs review</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {!r.acknowledged_at && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={ack.isPending}
                          onClick={() => ack.mutate(r.id)}
                        >
                          Mark reviewed
                        </Button>
                      )}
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
