import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { History, RefreshCw } from "lucide-react";
import { useAuditClearance, maskField } from "@/lib/audit-visibility";
import { MaskedAuditNotice } from "@/components/require-audit";

export type NexusAuditRow = {
  id: string;
  entity: string;
  entity_id: string | null;
  entity_label: string | null;
  action: string;
  actor_email: string | null;
  summary: string;
  created_at: string;
};

const ACTION_TONE: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  published: "default",
  activated: "default",
  created: "secondary",
  staged: "secondary",
  edited: "outline",
  paused: "outline",
  unpublished: "outline",
  discarded: "destructive",
  deleted: "destructive",
};

const ENTITY_LABELS: Record<string, string> = {
  draft: "Draft",
  opportunity: "Opportunity",
  scrape_source: "Scrape source",
};

function when(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** Audit trail of who published, discarded or edited drafts and scrape sources. */
export function NexusAuditLog() {
  const qc = useQueryClient();
  const { clearance, canView, isMasked, isLoading: rolesLoading } = useAuditClearance("nexus");
  const [scope, setScope] = useState<"all" | "draft" | "scrape_source">("all");
  const [search, setSearch] = useState("");

  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: ["nexus-audit"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("nexus_audit_log")
        .select("id, entity, entity_id, entity_label, action, actor_email, summary, created_at")
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []) as NexusAuditRow[];
    },
  });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const masked = (data ?? []).map((r) => ({
      ...r,
      actor_email: maskField(clearance, "email", r.actor_email),
      entity_label: maskField(clearance, "text", r.entity_label),
      summary: maskField(clearance, "text", r.summary) ?? "",
    }));
    return masked.filter((r) => {
      if (scope === "draft" && r.entity === "scrape_source") return false;
      if (scope === "scrape_source" && r.entity !== "scrape_source") return false;
      if (!q) return true;
      return [r.summary, r.entity_label, r.actor_email, r.action]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [data, scope, search, clearance]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="font-serif text-lg flex items-center gap-2">
              <History className="h-4 w-4 text-muted-foreground" /> Audit log
            </CardTitle>
            <CardDescription>
              Every publish, discard and edit on staged drafts, plus every scrape source change —
              with who did it and when.
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={isFetching}
            onClick={() => qc.invalidateQueries({ queryKey: ["nexus-audit"] })}
          >
            <RefreshCw className={`mr-1 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {isMasked && <MaskedAuditNotice />}
        <div className="flex flex-wrap gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, action or person…"
            className="h-9 max-w-xs"
          />
          <Select value={scope} onValueChange={(v) => setScope(v as typeof scope)}>
            <SelectTrigger className="h-9 w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All activity</SelectItem>
              <SelectItem value="draft">Drafts & listings</SelectItem>
              <SelectItem value="scrape_source">Scrape sources</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading || rolesLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : !canView ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            The Nexus audit log is restricted to authorised roles.
          </p>
        ) : error ? (
          <p className="text-sm text-destructive">
            {error instanceof Error ? error.message : "Could not load the audit log"}
          </p>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No activity recorded yet.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={ACTION_TONE[r.action] ?? "secondary"}>
                      {r.action.replace(/_/g, " ")}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {ENTITY_LABELS[r.entity] ?? r.entity}
                    </span>
                  </div>
                  <p className="mt-1 text-sm">{r.summary}</p>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <div>{r.actor_email ?? "System"}</div>
                  <div>{when(r.created_at)}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
