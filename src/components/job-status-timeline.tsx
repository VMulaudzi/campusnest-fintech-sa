import { Check, Circle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDateTimeSA } from "@/lib/dates";

export type JobTimelineInput = {
  created_at?: string | null;
  assigned_provider_id?: string | null;
  assigned_at?: string | null;
  scheduled_for?: string | null;
  work_started_at?: string | null;
  provider_acknowledged_at?: string | null;
  quote_submitted_at?: string | null;
  quote_status?: string | null;
  quote_decided_at?: string | null;
  completed_at?: string | null;
  completion_submitted_at?: string | null;
  completion_approved_at?: string | null;
  invoice_submitted_at?: string | null;
  paid_at?: string | null;
  status?: string | null;
};

export type Step = { key: string; label: string; at: string | null; note?: string | null };

const fmt = (v: string | null | undefined) => (v ? formatDateTimeSA(v) : null);

/** Report → accept → quote → work → verify → invoice, in the order a job actually moves. */
export function jobTimelineSteps(job: JobTimelineInput): Step[] {
  const quoteNote =
    job.quote_status === "approved"
      ? "Quote approved"
      : job.quote_status === "declined"
        ? "Quote declined"
        : job.quote_status === "submitted"
          ? "Awaiting your decision"
          : "No quote needed";
  return [
    { key: "reported", label: "Problem reported", at: fmt(job.created_at) },
    {
      key: "assigned",
      label: "Provider assigned",
      at: job.assigned_provider_id ? fmt(job.assigned_at ?? job.created_at) : null,
      note: job.assigned_provider_id ? null : "Not assigned yet",
    },
    { key: "accepted", label: "Provider accepted", at: fmt(job.provider_acknowledged_at) },
    {
      key: "scheduled",
      label: "Visit booked",
      at: fmt(job.scheduled_for),
      note: job.scheduled_for ? null : "No date booked yet",
    },
    {
      key: "quote",
      label: "Quote",
      at: fmt(job.quote_decided_at ?? job.quote_submitted_at),
      note: quoteNote,
    },
    { key: "started", label: "Work started", at: fmt(job.work_started_at) },
    {
      key: "work",
      label: "Work completed",
      at: fmt(job.completed_at ?? job.completion_submitted_at),
    },
    { key: "verify", label: "Completion verified", at: fmt(job.completion_approved_at) },
    { key: "invoice", label: "Invoice recorded", at: fmt(job.invoice_submitted_at) },
    { key: "paid", label: "Paid", at: fmt(job.paid_at) },
  ];
}

/** Vertical progress trail shown on a job card, for landlords and providers alike. */
export function JobStatusTimeline({ job, className }: { job: JobTimelineInput; className?: string }) {
  return <StepTrail steps={jobTimelineSteps(job)} className={className} />;
}

/** Generic completed/current/pending trail used by job and application progress. */
export function StepTrail({ steps, className }: { steps: Step[]; className?: string }) {
  const lastDone = steps.reduce((acc, s, i) => (s.at ? i : acc), -1);

  return (
    <ol className={cn("space-y-3", className)}>
      {steps.map((s, i) => {
        const done = Boolean(s.at);
        const current = !done && i === lastDone + 1;
        return (
          <li key={s.key} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border",
                  done
                    ? "border-primary bg-primary text-primary-foreground"
                    : current
                      ? "border-primary text-primary"
                      : "border-border text-muted-foreground",
                )}
              >
                {done ? (
                  <Check className="h-3.5 w-3.5" />
                ) : current ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Circle className="h-2 w-2 fill-current" />
                )}
              </span>
              {i < steps.length - 1 ? (
                <span className={cn("mt-1 w-px flex-1", done ? "bg-primary/40" : "bg-border")} />
              ) : null}
            </div>
            <div className="pb-1">
              <p className={cn("text-sm", done ? "font-medium" : "text-muted-foreground")}>{s.label}</p>
              <p className="text-xs text-muted-foreground">
                {s.at ?? (current ? "Next step" : "Pending")}
                {s.note ? ` · ${s.note}` : ""}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
