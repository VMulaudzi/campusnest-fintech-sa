import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, BadgeCheck, CircleDollarSign, Loader2, Wrench } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Kind = "referral" | "payment" | "outcome";

type Event = {
  id: string;
  kind: Kind;
  at: string;
  title: string;
  detail: string;
  building: string;
  tone?: "ok" | "warn";
};

const KIND_LABEL: Record<Kind, string> = {
  referral: "Maintenance referral",
  payment: "Payment",
  outcome: "Task completion",
};

const money = (n: number) =>
  new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
    maximumFractionDigits: 0,
  }).format(n);

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-ZA", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const fmtHours = (h: number | null) => {
  if (h == null) return "—";
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} d`;
};

const fmtRate = (r: number | null) => (r == null ? "—" : `${Math.round(r * 100)}%`);

function KindIcon({ kind }: { kind: Kind }) {
  if (kind === "payment") return <CircleDollarSign className="h-4 w-4" aria-hidden />;
  if (kind === "outcome") return <BadgeCheck className="h-4 w-4" aria-hidden />;
  return <Wrench className="h-4 w-4" aria-hidden />;
}

/** Recent maintenance referrals, rent payments and job completion outcomes for the provider's buildings. */
export function ProviderActivityTimeline({
  buildings,
}: {
  buildings: { id: string; name: string }[];
}) {
  const ids = useMemo(() => buildings.map((b) => b.id).sort(), [buildings]);
  const nameOf = useMemo(() => new Map(buildings.map((b) => [b.id, b.name])), [buildings]);
  const [filter, setFilter] = useState<"all" | Kind>("all");

  const q = useQuery({
    enabled: ids.length > 0,
    queryKey: ["provider-activity-timeline", ids],
    queryFn: async () => {
      const [maint, inv] = await Promise.all([
        supabase
          .from("maintenance_requests")
          .select(
            "id, accommodation_id, title, category, priority, status, created_at, completion_submitted_at, completion_approved_at, completed_at, paid_at, final_cost, completed_by_name, reporter_name, provider_acknowledged_at, due_at",
          )

          .in("accommodation_id", ids)
          .order("created_at", { ascending: false })
          .limit(60),
        supabase
          .from("invoices")
          .select(
            "id, accommodation_id, reference, amount, amount_paid, status, updated_at, period_month",
          )
          .in("accommodation_id", ids)
          .gt("amount_paid", 0)
          .order("updated_at", { ascending: false })
          .limit(40),
      ]);
      if (maint.error) throw maint.error;
      if (inv.error) throw inv.error;
      return { maint: maint.data ?? [], inv: inv.data ?? [] };
    },
  });

  const events = useMemo<Event[]>(() => {
    const out: Event[] = [];
    for (const m of q.data?.maint ?? []) {
      const building = nameOf.get(m.accommodation_id) ?? "Residence";
      out.push({
        id: `${m.id}-new`,
        kind: "referral",
        at: m.created_at,
        title: m.title,
        detail: `${String(m.category).replaceAll("_", " ")} · ${m.priority} priority${m.reporter_name ? ` · reported by ${m.reporter_name}` : ""}`,
        building,
      });
      if (m.completion_submitted_at) {
        out.push({
          id: `${m.id}-submitted`,
          kind: "outcome",
          at: m.completion_submitted_at,
          title: `Completion submitted — ${m.title}`,
          detail: m.completed_by_name
            ? `Signed off by ${m.completed_by_name}`
            : "Awaiting your approval",
          building,
          tone: "warn",
        });
      }
      if (m.completion_approved_at ?? m.completed_at) {
        out.push({
          id: `${m.id}-done`,
          kind: "outcome",
          at: (m.completion_approved_at ?? m.completed_at) as string,
          title: `Job completed — ${m.title}`,
          detail: m.final_cost
            ? `Final cost ${money(Number(m.final_cost))}`
            : "Approved and closed",
          building,
          tone: "ok",
        });
      }
      if (m.paid_at) {
        out.push({
          id: `${m.id}-paid`,
          kind: "payment",
          at: m.paid_at,
          title: `Contractor paid — ${m.title}`,
          detail: m.final_cost ? money(Number(m.final_cost)) : "Payment recorded",
          building,
          tone: "ok",
        });
      }
    }
    for (const i of q.data?.inv ?? []) {
      out.push({
        id: `${i.id}-rent`,
        kind: "payment",
        at: i.updated_at,
        title: `Rent payment received${i.reference ? ` — ${i.reference}` : ""}`,
        detail: `${money(Number(i.amount_paid))} of ${money(Number(i.amount))} · ${i.status}`,
        building: nameOf.get(i.accommodation_id ?? "") ?? "Residence",
        tone: Number(i.amount_paid) >= Number(i.amount) ? "ok" : "warn",
      });
    }
    return out
      .filter((e) => !!e.at)
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 40);
  }, [q.data, nameOf]);

  /** SLA metrics for maintenance referrals in the loaded window. */
  const sla = useMemo(() => {
    const reqs = q.data?.maint ?? [];
    const total = reqs.length;
    const responses: number[] = [];
    let completed = 0;
    let overdue = 0;
    const now = Date.now();
    for (const m of reqs) {
      const firstResponse =
        m.provider_acknowledged_at ?? m.completion_submitted_at ?? m.completed_at;
      if (firstResponse) {
        responses.push(
          (new Date(firstResponse).getTime() - new Date(m.created_at).getTime()) / 3_600_000,
        );
      }
      const done = m.completion_approved_at ?? m.completed_at;
      if (done) completed += 1;
      if (m.due_at) {
        const due = new Date(m.due_at).getTime();
        if (done ? new Date(done).getTime() > due : now > due) overdue += 1;
      }
    }
    const avgResponseHours = responses.length
      ? responses.reduce((a, b) => a + b, 0) / responses.length
      : null;
    return {
      total,
      avgResponseHours,
      completionRate: total ? completed / total : null,
      overdueRate: total ? overdue / total : null,
      overdue,
      completed,
    };
  }, [q.data]);

  const shown = filter === "all" ? events : events.filter((e) => e.kind === filter);

  if (buildings.length === 0) return null;

  return (
    <Card className="mb-4">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-primary" aria-hidden /> Activity timeline
            </CardTitle>
            <CardDescription>
              Recent maintenance referrals, payments and job completion outcomes across your
              buildings.
            </CardDescription>
          </div>
          <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
            <SelectTrigger className="h-9 w-[200px]" aria-label="Filter activity type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All activity</SelectItem>
              <SelectItem value="referral">Maintenance referrals</SelectItem>
              <SelectItem value="payment">Payments</SelectItem>
              <SelectItem value="outcome">Task completions</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>

      <CardContent>
        {!q.isLoading && sla.total > 0 ? (
          <dl className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border bg-muted/40 p-3">
              <dt className="text-xs text-muted-foreground">Avg time to first response</dt>
              <dd className="text-lg font-semibold">{fmtHours(sla.avgResponseHours)}</dd>
              <p className="text-xs text-muted-foreground">Across {sla.total} referrals</p>
            </div>
            <div className="rounded-lg border bg-muted/40 p-3">
              <dt className="text-xs text-muted-foreground">Completion rate</dt>
              <dd className="text-lg font-semibold">{fmtRate(sla.completionRate)}</dd>
              <p className="text-xs text-muted-foreground">
                {sla.completed} of {sla.total} closed
              </p>
            </div>
            <div className="rounded-lg border bg-muted/40 p-3">
              <dt className="text-xs text-muted-foreground">Overdue ratio</dt>
              <dd className={`text-lg font-semibold ${sla.overdue ? "text-destructive" : ""}`}>
                {fmtRate(sla.overdueRate)}
              </dd>
              <p className="text-xs text-muted-foreground">{sla.overdue} past due date</p>
            </div>
          </dl>
        ) : null}
        {q.isLoading ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading recent activity…
          </div>
        ) : shown.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">
            No activity recorded yet for this filter.
          </p>
        ) : (
          <ol className="relative space-y-4 border-l pl-5">
            {shown.map((e) => (
              <li key={e.id} className="relative">
                <span
                  className={`absolute -left-[27px] flex h-5 w-5 items-center justify-center rounded-full ring-4 ring-background ${
                    e.tone === "ok"
                      ? "bg-primary/15 text-primary"
                      : e.tone === "warn"
                        ? "bg-amber-500/15 text-amber-600"
                        : "bg-muted text-muted-foreground"
                  }`}
                >
                  <KindIcon kind={e.kind} />
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{e.title}</p>
                  <Badge variant="outline" className="text-[10px]">
                    {KIND_LABEL[e.kind]}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">{e.detail}</p>
                <p className="text-xs text-muted-foreground">
                  {e.building} · {when(e.at)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
