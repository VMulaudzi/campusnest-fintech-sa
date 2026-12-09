import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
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
import { RefreshCw, ShieldAlert } from "lucide-react";

export const Route = createFileRoute("/admin/coach-errors")({
  head: () => ({
    meta: [
      { title: "Career Coach error log — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Track Career Coach conversation failures and permission errors with timestamps, affected users and error codes.",
      },
      { property: "og:title", content: "Career Coach error log — Grow-Link Admin" },
      {
        property: "og:description",
        content:
          "Monitor coach conversation failures and permission errors across Grow-Link Nexus.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="audit_log">
      <Page />
    </RequireModule>
  ),
});

type CoachError = {
  id: string;
  user_id: string | null;
  conversation_id: string | null;
  stage: string;
  error_message: string;
  error_code: string | null;
  is_permission_error: boolean;
  context: Record<string, unknown> | null;
  created_at: string;
};

const STAGE_LABEL: Record<string, string> = {
  load_conversation: "Load conversation",
  load_messages: "Load messages",
  send_message: "Send message",
};

function Page() {
  const qc = useQueryClient();
  const [stage, setStage] = useState("all");
  const [kind, setKind] = useState("all");
  const [search, setSearch] = useState("");

  const q = useQuery({
    queryKey: ["coach_error_log", stage, kind],
    queryFn: async () => {
      let query = supabase
        .from("coach_error_log" as never)
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (stage !== "all") query = query.eq("stage", stage);
      if (kind === "permission") query = query.eq("is_permission_error", true);
      if (kind === "other") query = query.eq("is_permission_error", false);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as CoachError[];
    },
  });

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return q.data ?? [];
    return (q.data ?? []).filter((r) =>
      [r.error_message, r.error_code, r.stage, r.user_id, r.conversation_id]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term)),
    );
  }, [q.data, search]);

  const permissionCount = (q.data ?? []).filter((r) => r.is_permission_error).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Career Coach errors"
        description="Conversation failures and permission errors reported by the coach, with timestamps."
      />

      <div className="flex flex-wrap items-center gap-2">
        <Select value={stage} onValueChange={setStage}>
          <SelectTrigger className="w-[190px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All stages</SelectItem>
            <SelectItem value="load_conversation">Load conversation</SelectItem>
            <SelectItem value="load_messages">Load messages</SelectItem>
            <SelectItem value="send_message">Send message</SelectItem>
          </SelectContent>
        </Select>
        <Select value={kind} onValueChange={setKind}>
          <SelectTrigger className="w-[190px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All errors</SelectItem>
            <SelectItem value="permission">Permission errors</SelectItem>
            <SelectItem value="other">Other failures</SelectItem>
          </SelectContent>
        </Select>
        <Input
          className="w-[260px]"
          placeholder="Search message, code, user…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => qc.invalidateQueries({ queryKey: ["coach_error_log"] })}
        >
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh
        </Button>
        {permissionCount > 0 && (
          <Badge variant="destructive" className="gap-1">
            <ShieldAlert className="h-3.5 w-3.5" /> {permissionCount} permission{" "}
            {permissionCount === 1 ? "error" : "errors"}
          </Badge>
        )}
      </div>

      <Card className="p-0 overflow-x-auto">
        {q.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : q.error ? (
          <p className="p-4 text-sm text-destructive">{(q.error as Error).message}</p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">No coach errors logged. 🎉</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Error</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>User</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {new Date(r.created_at).toLocaleString()}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {STAGE_LABEL[r.stage] ?? r.stage}
                  </TableCell>
                  <TableCell>
                    <Badge variant={r.is_permission_error ? "destructive" : "secondary"}>
                      {r.is_permission_error ? "Permission" : "Failure"}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-[420px] text-sm">{r.error_message}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {r.error_code ?? "—"}
                  </TableCell>
                  <TableCell className="font-mono text-[11px] text-muted-foreground">
                    {r.user_id ? `${r.user_id.slice(0, 8)}…` : "anonymous"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
