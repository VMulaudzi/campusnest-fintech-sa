import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Loader2, Timer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { downloadCSV } from "@/lib/table-export";

type SlaRow = {
  key: string;
  label: string;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  avgToDeliveredMins: number | null;
  medianToDeliveredMins: number | null;
  avgToReadMins: number | null;
  medianToReadMins: number | null;
};

const mins = (from: string, to: string) =>
  (new Date(to).getTime() - new Date(from).getTime()) / 60_000;

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const avg = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

const fmtDuration = (m: number | null) => {
  if (m == null) return "—";
  if (m < 1) return "<1 min";
  if (m < 60) return `${Math.round(m)} min`;
  if (m < 1440) return `${(m / 60).toFixed(1)} h`;
  return `${(m / 1440).toFixed(1)} d`;
};

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");

/** Response SLAs (time to delivered / time to read) for provider notifications, by provider and category. */
export function NotificationSlaCard() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [groupBy, setGroupBy] = useState<"provider" | "category" | "template" | "channel">(
    "provider",
  );

  const q = useQuery({
    queryKey: ["notification-sla", from, to],
    queryFn: async () => {
      let logQ = supabase
        .from("message_log")
        .select("id, channel, status, context, created_at, delivered_at, read_at, failed_at")
        .like("context", "maintenance:%")
        .order("created_at", { ascending: false })
        .limit(2000);
      if (from) logQ = logQ.gte("created_at", `${from}T00:00:00.000Z`);
      if (to) logQ = logQ.lte("created_at", `${to}T23:59:59.999Z`);
      const { data: logs, error } = await logQ;
      if (error) throw error;

      const requestIds = Array.from(
        new Set(
          (logs ?? [])
            .map((l) => String(l.context ?? "").split(":")[1])
            .filter(Boolean) as string[],
        ),
      );
      if (requestIds.length === 0) return { logs: logs ?? [], requests: [] as MaintRow[] };

      const { data: reqs, error: reqErr } = await supabase
        .from("maintenance_requests")
        .select("id, category, assigned_provider_id, service_providers:assigned_provider_id(name)")
        .in("id", requestIds);
      if (reqErr) throw reqErr;
      return { logs: logs ?? [], requests: (reqs ?? []) as unknown as MaintRow[] };
    },
  });

  type MaintRow = {
    id: string;
    category: string | null;
    assigned_provider_id: string | null;
    service_providers: { name: string } | null;
  };

  const rows = useMemo<SlaRow[]>(() => {
    const logs = q.data?.logs ?? [];
    const byId = new Map((q.data?.requests ?? []).map((r) => [r.id, r]));
    const buckets = new Map<
      string,
      {
        label: string;
        sent: number;
        delivered: number;
        read: number;
        failed: number;
        d: number[];
        r: number[];
      }
    >();

    for (const l of logs) {
      const parts = String(l.context ?? "").split(":");
      const reqId = parts[1];
      const templateKey = parts[2] ?? "notification";
      const req = reqId ? byId.get(reqId) : undefined;
      if (!req) continue;
      const channel = String(l.channel ?? "unknown");
      let key: string;
      let label: string;
      if (groupBy === "provider") {
        key = req.assigned_provider_id ?? "unassigned";
        label = req.service_providers?.name ?? "Unassigned";
      } else if (groupBy === "category") {
        key = String(req.category ?? "other");
        label = key.replaceAll("_", " ");
      } else if (groupBy === "channel") {
        key = channel;
        label = channel === "whatsapp" ? "WhatsApp" : channel;
      } else {
        key = `${templateKey}|${channel}`;
        label = `${templateKey.replaceAll("_", " ")} · ${channel === "whatsapp" ? "WhatsApp" : channel}`;
      }

      const b = buckets.get(key) ?? {
        label,
        sent: 0,
        delivered: 0,
        read: 0,
        failed: 0,
        d: [],
        r: [],
      };
      b.sent += 1;
      if (l.failed_at || l.status === "failed") b.failed += 1;
      if (l.delivered_at) {
        b.delivered += 1;
        b.d.push(mins(l.created_at, l.delivered_at));
      }
      if (l.read_at) {
        b.read += 1;
        b.r.push(mins(l.created_at, l.read_at));
      }
      buckets.set(key, b);
    }

    return Array.from(buckets.entries())
      .map(([key, b]) => ({
        key,
        label: b.label,
        sent: b.sent,
        delivered: b.delivered,
        read: b.read,
        failed: b.failed,
        avgToDeliveredMins: avg(b.d),
        medianToDeliveredMins: median(b.d),
        avgToReadMins: avg(b.r),
        medianToReadMins: median(b.r),
      }))
      .sort((a, b) => b.sent - a.sent);
  }, [q.data, groupBy]);

  const totals = useMemo(() => {
    const sent = rows.reduce((s, r) => s + r.sent, 0);
    const delivered = rows.reduce((s, r) => s + r.delivered, 0);
    const read = rows.reduce((s, r) => s + r.read, 0);
    const failed = rows.reduce((s, r) => s + r.failed, 0);
    return { sent, delivered, read, failed };
  }, [rows]);

  /** Best performing bucket by read rate (min 3 sends), used to highlight the winning wording/channel. */
  const bestKey = useMemo(() => {
    const eligible = rows.filter((r) => r.sent >= 3);
    if (!eligible.length) return null;
    return eligible.reduce((best, r) => (r.read / r.sent > best.read / best.sent ? r : best)).key;
  }, [rows]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Timer className="h-4 w-4" /> Notification response SLAs
          </CardTitle>
          <CardDescription>
            Time to delivered and time to read for maintenance notifications, grouped by service
            provider or category.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-end justify-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="sla-from" className="text-xs text-muted-foreground">
              From
            </Label>
            <Input
              id="sla-from"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
              className="h-9 w-[9.5rem]"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sla-to" className="text-xs text-muted-foreground">
              To
            </Label>
            <Input
              id="sla-to"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
              className="h-9 w-[9.5rem]"
            />
          </div>
          <Button
            variant="outline"
            disabled={!rows.length}
            onClick={() =>
              downloadCSV<SlaRow>(`notification-sla-by-${groupBy}`, rows, [
                {
                  header:
                    groupBy === "provider"
                      ? "Provider"
                      : groupBy === "category"
                        ? "Category"
                        : groupBy === "channel"
                          ? "Channel"
                          : "Template · channel",
                  value: (r) => r.label,
                },
                { header: "Sent", value: (r) => r.sent },
                { header: "Delivered", value: (r) => r.delivered },
                { header: "Read", value: (r) => r.read },
                { header: "Failed", value: (r) => r.failed },
                {
                  header: "Avg to delivered (min)",
                  value: (r) =>
                    r.avgToDeliveredMins == null ? "" : r.avgToDeliveredMins.toFixed(1),
                },
                {
                  header: "Median to delivered (min)",
                  value: (r) =>
                    r.medianToDeliveredMins == null ? "" : r.medianToDeliveredMins.toFixed(1),
                },
                {
                  header: "Avg to read (min)",
                  value: (r) => (r.avgToReadMins == null ? "" : r.avgToReadMins.toFixed(1)),
                },
                {
                  header: "Median to read (min)",
                  value: (r) => (r.medianToReadMins == null ? "" : r.medianToReadMins.toFixed(1)),
                },
              ])
            }
          >
            <Download className="mr-1 h-4 w-4" /> Export CSV
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs value={groupBy} onValueChange={(v) => setGroupBy(v as typeof groupBy)}>
            <TabsList>
              <TabsTrigger value="provider">By provider</TabsTrigger>
              <TabsTrigger value="category">By category</TabsTrigger>
              <TabsTrigger value="template">By template</TabsTrigger>
              <TabsTrigger value="channel">By channel</TabsTrigger>
            </TabsList>
          </Tabs>
          <p className="text-xs text-muted-foreground">
            {totals.sent} sent · {pct(totals.delivered, totals.sent)} delivered ·{" "}
            {pct(totals.read, totals.sent)} read · {pct(totals.failed, totals.sent)} failed
          </p>
        </div>

        {q.isLoading ? (
          <div className="flex justify-center p-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : q.isError ? (
          <p className="text-sm text-destructive">{(q.error as Error).message}</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No maintenance notifications in this period yet. SLAs appear once providers are notified
            about jobs.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    {groupBy === "template"
                      ? "Template · channel"
                      : groupBy === "channel"
                        ? "Channel"
                        : groupBy === "provider"
                          ? "Provider"
                          : "Category"}
                  </TableHead>
                  <TableHead className="text-right">Sent</TableHead>
                  <TableHead className="text-right">Delivered</TableHead>
                  <TableHead className="text-right">Read</TableHead>
                  <TableHead className="text-right">Failed</TableHead>
                  <TableHead className="text-right">Avg → delivered</TableHead>
                  <TableHead className="text-right">Median → delivered</TableHead>
                  <TableHead className="text-right">Avg → read</TableHead>
                  <TableHead className="text-right">Median → read</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.key}>
                    <TableCell className="font-medium capitalize">
                      {r.label}
                      {r.key === bestKey ? (
                        <Badge className="ml-2" variant="secondary">
                          Best read rate
                        </Badge>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right">{r.sent}</TableCell>
                    <TableCell className="text-right">
                      {r.delivered}{" "}
                      <span className="text-xs text-muted-foreground">
                        ({pct(r.delivered, r.sent)})
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      {r.read}{" "}
                      <span className="text-xs text-muted-foreground">({pct(r.read, r.sent)})</span>
                    </TableCell>
                    <TableCell className={`text-right ${r.failed ? "text-destructive" : ""}`}>
                      {r.failed}{" "}
                      <span className="text-xs text-muted-foreground">
                        ({pct(r.failed, r.sent)})
                      </span>
                    </TableCell>

                    <TableCell className="text-right">
                      {fmtDuration(r.avgToDeliveredMins)}
                    </TableCell>
                    <TableCell className="text-right">
                      {fmtDuration(r.medianToDeliveredMins)}
                    </TableCell>
                    <TableCell className="text-right">{fmtDuration(r.avgToReadMins)}</TableCell>
                    <TableCell className="text-right">{fmtDuration(r.medianToReadMins)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
