import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { Trash2, RefreshCw } from "lucide-react";

type DeletionRow = {
  id: string;
  entity_id: string | null;
  entity_label: string | null;
  action: string;
  actor_email: string | null;
  org_id: string | null;
  org_name: string | null;
  old_value: Record<string, unknown> | null;
  created_at: string;
};

function when(iso: string) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Deletion trail for opportunity listings: who removed a listing, when,
 * and which employer organisation it belonged to.
 */
export function OpportunityDeletionLog() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");

  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: ["opportunity-deletions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("nexus_audit_log")
        .select("id, entity_id, entity_label, action, actor_email, org_id, org_name, old_value, created_at")
        .in("action", ["deleted", "discarded"])
        .in("entity", ["opportunity", "draft"])
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as unknown as DeletionRow[];
    },
  });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data ?? [];
    return (data ?? []).filter((r) =>
      [r.entity_label, r.org_name, r.actor_email, r.action].filter(Boolean).join(" ").toLowerCase().includes(q),
    );
  }, [data, search]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="font-serif text-lg flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-muted-foreground" /> Deletion audit trail
            </CardTitle>
            <CardDescription>
              Every removed listing, with the person who deleted it, the exact time, and the employer organisation it belonged to.
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={isFetching}
            onClick={() => qc.invalidateQueries({ queryKey: ["opportunity-deletions"] })}
          >
            <RefreshCw className={`mr-1 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by listing, organisation or person…"
          className="h-9 max-w-xs"
        />

        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : error ? (
          <p className="text-sm text-destructive">
            {error instanceof Error ? error.message : "Could not load the deletion trail"}
          </p>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No listings have been deleted yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {rows.map((r) => {
              const type = (r.old_value?.type as string | undefined)?.replace(/_/g, " ");
              return (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="destructive">{r.action === "deleted" ? "Deleted" : "Discarded"}</Badge>
                      {type ? <span className="text-xs text-muted-foreground">{type}</span> : null}
                    </div>
                    <p className="mt-1 text-sm font-medium">{r.entity_label ?? "Untitled listing"}</p>
                    <p className="text-xs text-muted-foreground">
                      Organisation: {r.org_name ?? "—"}
                    </p>
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <div>Deleted by {r.actor_email ?? "System"}</div>
                    <div>{when(r.created_at)}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
