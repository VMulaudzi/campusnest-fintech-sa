import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, UserCircle2, Clock, AlertTriangle } from "lucide-react";
import { reasonLabel } from "@/lib/application-reasons";
import { useAuditClearance, maskField } from "@/lib/audit-visibility";
import { MaskedAuditNotice } from "@/components/require-audit";

export type AuditEvent = {
  id: string;
  created_at: string;
  from_status: string | null;
  to_status: string | null;
  note: string | null;
  reason_code: string | null;
  reason_detail: string | null;
  actor_email: string | null;
  actor_user_id: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  approved: "Approved",
  room_allocated: "Room allocated",
  waitlisted: "Waitlisted",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

const STATUS_BADGE: Record<string, string> = {
  submitted: "bg-muted text-foreground",
  under_review: "bg-info-soft text-info",
  approved: "bg-success-soft text-success-ink",
  room_allocated: "bg-success-soft text-success-ink",
  waitlisted: "bg-warning-soft text-warning",
  rejected: "bg-destructive-soft text-destructive-soft-foreground",
  withdrawn: "bg-muted text-foreground",
};

const label = (s: string | null) => (s ? (STATUS_LABEL[s] ?? s.replaceAll("_", " ")) : "New");
const badge = (s: string | null) =>
  s ? (STATUS_BADGE[s] ?? "bg-muted text-foreground") : "bg-muted text-foreground";

function relative(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return days < 31 ? `${days}d ago` : new Date(iso).toLocaleDateString();
}

export function useApplicationAudit(applicationId: string) {
  return useQuery({
    queryKey: ["application_events", applicationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("application_events")
        .select(
          "id, created_at, from_status, to_status, note, reason_code, reason_detail, actor_email, actor_user_id",
        )
        .eq("application_id", applicationId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as AuditEvent[];
    },
  });
}

/** Full status-change audit trail: who changed it, when, and why. */
export function ApplicationAuditLog({ applicationId }: { applicationId: string }) {
  const { data, isLoading, error } = useApplicationAudit(applicationId);
  const {
    clearance,
    canView,
    isMasked,
    isLoading: rolesLoading,
  } = useAuditClearance("application");

  if (isLoading || rolesLoading) return <Skeleton className="h-24 w-full" />;
  if (!canView) {
    return (
      <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
        The status history for this application is restricted to authorised roles.
      </p>
    );
  }
  if (error) {
    return (
      <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
        You do not have permission to view this application's audit log.
      </p>
    );
  }

  const events = data ?? [];
  if (events.length === 0) {
    return <p className="text-xs text-muted-foreground">No status changes recorded yet.</p>;
  }

  return (
    <>
      {isMasked && <MaskedAuditNotice className="mb-3" />}
      <ol className="relative space-y-3 border-l pl-4">
        {events.map((e) => {
          const flagged = e.to_status === "rejected" || e.to_status === "withdrawn";
          const needsReason = flagged || e.to_status === "waitlisted";
          return (
            <li key={e.id} className="relative">
              <span
                className={`absolute -left-[21px] top-2 h-2.5 w-2.5 rounded-full ring-2 ring-background ${
                  flagged ? "bg-destructive" : "bg-primary"
                }`}
              />
              <div
                className={`rounded-md border p-2.5 text-xs ${flagged ? "border-destructive/40 bg-destructive-soft/50" : ""}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className={badge(e.from_status)}>
                    {label(e.from_status)}
                  </Badge>
                  <ArrowRight className="h-3 w-3 text-muted-foreground" />
                  <Badge variant="secondary" className={badge(e.to_status)}>
                    {label(e.to_status)}
                  </Badge>
                  <span className="ml-auto inline-flex items-center gap-1 text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    <time dateTime={e.created_at} title={new Date(e.created_at).toLocaleString()}>
                      {new Date(e.created_at).toLocaleString()} · {relative(e.created_at)}
                    </time>
                  </span>
                </div>

                <p className="mt-1.5 inline-flex items-center gap-1 text-muted-foreground">
                  <UserCircle2 className="h-3 w-3" />
                  {maskField(clearance, "email", e.actor_email) ??
                    (e.actor_user_id ? "Signed-in user" : "System")}
                </p>

                {e.reason_code && (
                  <div className="mt-1.5">
                    <p
                      className={`inline-flex items-center gap-1 font-medium ${flagged ? "text-destructive" : ""}`}
                    >
                      {flagged && <AlertTriangle className="h-3 w-3" />}
                      Reason: {reasonLabel(e.reason_code)}
                    </p>
                    {maskField(clearance, "text", e.reason_detail) && (
                      <p className="mt-1 whitespace-pre-wrap rounded border border-dashed p-2 text-muted-foreground">
                        {maskField(clearance, "text", e.reason_detail)}
                      </p>
                    )}
                  </div>
                )}

                {e.note && (
                  <p className="mt-1.5 whitespace-pre-wrap rounded bg-muted p-2">
                    {maskField(clearance, "text", e.note)}
                  </p>
                )}

                {needsReason && !e.reason_code && !e.note && (
                  <p className="mt-1.5 text-muted-foreground">
                    No reason or note captured for this change.
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Compact "first reached this status at" summary derived from the audit trail. */
export function ApplicationStatusSummary({ applicationId }: { applicationId: string }) {
  const { data, isLoading } = useApplicationAudit(applicationId);
  if (isLoading) return <Skeleton className="h-12 w-full" />;
  const events = [...(data ?? [])].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
  if (events.length === 0) return null;

  const milestones = [
    "submitted",
    "under_review",
    "approved",
    "room_allocated",
    "rejected",
    "withdrawn",
    "waitlisted",
  ]
    .map((s) => ({ status: s, event: events.find((e) => e.to_status === s) }))
    .filter((m) => m.event);

  return (
    <div className="grid gap-1.5 rounded-md border bg-muted/30 p-2.5 text-xs sm:grid-cols-2">
      {milestones.map(({ status, event }) => (
        <div key={status} className="flex items-center gap-2">
          <Badge variant="secondary" className={badge(status)}>
            {label(status)}
          </Badge>
          <span className="text-muted-foreground">
            {new Date(event!.created_at).toLocaleString()}
            {event!.actor_email ? ` · ${event!.actor_email}` : ""}
          </span>
        </div>
      ))}
    </div>
  );
}
