import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RefreshCw, MessageSquare, AlertTriangle } from "lucide-react";
import { getCoachMessageDebug, type CoachMessageRow } from "@/lib/coach-messages-admin.functions";

export const Route = createFileRoute("/admin/coach-messages")({
  head: () => ({
    meta: [
      { title: "Coach messages debugger — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Inspect Career Coach messages per user with timestamps, request payloads and error status for debugging.",
      },
      { property: "og:title", content: "Coach messages debugger — Grow-Link Admin" },
      {
        property: "og:description",
        content: "Per-user Career Coach message inspection with payloads and error status.",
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

const STATUS_STYLES: Record<
  CoachMessageRow["error_status"],
  { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  ok: { label: "OK", variant: "secondary" },
  failed: { label: "Failed", variant: "destructive" },
  permission_denied: { label: "Permission denied", variant: "destructive" },
  no_reply: { label: "No reply", variant: "outline" },
};

function fmt(ts: string | null) {
  if (!ts) return "—";
  return new Date(ts).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "medium" });
}

function Page() {
  const fetchDebug = useServerFn(getCoachMessageDebug);
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["coach-message-debug", selected],
    queryFn: () => fetchDebug({ data: { userId: selected } }),
  });

  const users = useMemo(() => query.data?.users ?? [], [query.data?.users]);
  const messages = query.data?.messages ?? [];

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [u.email, u.full_name, u.user_id].some((v) => (v ?? "").toLowerCase().includes(q)),
    );
  }, [users, search]);

  const selectedUser = users.find((u) => u.user_id === selected) ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coach messages debugger"
        description="Inspect Career Coach messages per user — timestamps, request payload and error status."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        }
      />

      {query.error ? (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Could not load coach messages</AlertTitle>
          <AlertDescription>{(query.error as Error).message}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Users</h2>
            {selected ? (
              <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
                Clear
              </Button>
            ) : null}
          </div>
          <Input
            placeholder="Search name, email or user id"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
            {query.isLoading ? (
              <>
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </>
            ) : filteredUsers.length === 0 ? (
              <p className="text-sm text-muted-foreground">No coach activity found.</p>
            ) : (
              filteredUsers.map((u) => (
                <button
                  key={u.user_id}
                  type="button"
                  onClick={() => setSelected(u.user_id)}
                  className={`w-full rounded-md border p-3 text-left transition-colors ${
                    selected === u.user_id ? "border-primary bg-primary/5" : "hover:bg-muted/50"
                  }`}
                >
                  <div className="truncate text-sm font-medium">
                    {u.full_name || u.email || u.user_id}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {u.email ?? u.user_id}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge variant="secondary">{u.messages} msgs</Badge>
                    <Badge variant="outline">{u.conversations} convs</Badge>
                    {u.errors > 0 ? <Badge variant="destructive">{u.errors} errors</Badge> : null}
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    Last: {fmt(u.last_activity)}
                  </div>
                </button>
              ))
            )}
          </div>
        </Card>

        <Card className="p-4">
          <div className="mb-3 flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold">
              {selectedUser
                ? `Messages — ${selectedUser.full_name || selectedUser.email || selectedUser.user_id}`
                : "Recent messages (all users)"}
            </h2>
            <Badge variant="outline" className="ml-auto">
              {messages.length}
            </Badge>
          </div>

          {query.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : messages.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No messages to show.</p>
          ) : (
            <div className="max-h-[560px] overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Conversation</TableHead>
                    <TableHead>Content</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Payload</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {messages.map((m) => {
                    const status = STATUS_STYLES[m.error_status];
                    return (
                      <Fragment key={m.id}>
                        <TableRow>
                          <TableCell className="whitespace-nowrap text-xs">
                            {fmt(m.created_at)}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{m.role}</Badge>
                          </TableCell>
                          <TableCell className="max-w-[160px] truncate text-xs">
                            {m.conversation_title || m.conversation_id.slice(0, 8)}
                          </TableCell>
                          <TableCell className="max-w-[320px] truncate text-xs">
                            {m.content}
                          </TableCell>
                          <TableCell>
                            <Badge variant={status.variant}>{status.label}</Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setExpanded(expanded === m.id ? null : m.id)}
                            >
                              {expanded === m.id ? "Hide" : "View"}
                            </Button>
                          </TableCell>
                        </TableRow>
                        {expanded === m.id ? (
                          <TableRow>
                            <TableCell colSpan={6} className="bg-muted/40">
                              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all text-[11px]">
                                {JSON.stringify(m.request_payload, null, 2)}
                              </pre>
                              {m.error_message ? (
                                <p className="mt-2 text-xs text-destructive">
                                  {m.error_code ? `[${m.error_code}] ` : ""}
                                  {m.error_message}
                                </p>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
