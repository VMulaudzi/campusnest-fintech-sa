import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { FileText, ShieldCheck, Gauge, Building2, History } from "lucide-react";

type Entry = {
  id: string;
  entity: "application" | "score" | "document" | "inspection";
  action: string;
  actor_email: string | null;
  summary: string | null;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  created_at: string;
};

const ENTITY_META: Record<
  Entry["entity"],
  { icon: React.ComponentType<{ className?: string }>; color: string; label: string }
> = {
  application: { icon: Building2, color: "bg-primary/10 text-primary", label: "Application" },
  score: { icon: Gauge, color: "bg-warning/10 text-warning dark:text-warning", label: "Score" },
  document: { icon: FileText, color: "bg-info/10 text-info dark:text-info", label: "Document" },
  inspection: {
    icon: ShieldCheck,
    color: "bg-success/10 text-success-ink dark:text-success-ink",
    label: "Inspection",
  },
};

export function AuditTrailTab({ applicationId }: { applicationId: string }) {
  const q = useQuery({
    queryKey: ["accred_audit", applicationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_audit_log")
        .select("*")
        .eq("application_id", applicationId)
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as Entry[];
    },
    refetchOnWindowFocus: false,
  });

  if (q.isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    );
  }

  const rows = q.data ?? [];

  if (rows.length === 0) {
    return (
      <Card className="p-10 text-center shadow-soft">
        <History className="mx-auto h-8 w-8 text-muted-foreground" />
        <p className="mt-3 text-sm text-muted-foreground">
          No audit events yet for this application.
        </p>
      </Card>
    );
  }

  return (
    <Card className="p-4 shadow-soft">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="font-serif text-lg font-semibold">Audit trail</h3>
          <p className="text-xs text-muted-foreground">
            Every status change, score edit, document upload, and inspection update — with timestamp
            and user.
          </p>
        </div>
        <Badge variant="secondary">
          {rows.length} event{rows.length === 1 ? "" : "s"}
        </Badge>
      </div>

      <ol className="relative space-y-4 border-l border-border pl-6">
        {rows.map((r) => {
          const meta = ENTITY_META[r.entity];
          const Icon = meta.icon;
          return (
            <li key={r.id} className="relative">
              <span
                className={`absolute -left-[34px] grid h-7 w-7 place-items-center rounded-full ${meta.color}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <Badge variant="outline" className="text-[10px] uppercase">
                  {meta.label}
                </Badge>
                <span className="text-sm font-medium">{r.summary ?? r.action}</span>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                <span>{new Date(r.created_at).toLocaleString()}</span>
                <span>·</span>
                <span>{r.actor_email ?? "system"}</span>
                <span className="font-mono">{r.action}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
