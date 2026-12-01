import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/admin/site-visitors")({
  head: () => ({
    meta: [
      { title: "Website visitors — Grow-Link" },
      { name: "description", content: "Who visited Grow-Link, where they came from and which pages they used." },
      { property: "og:title", content: "Website visitors — Grow-Link" },
      { property: "og:description", content: "Who visited Grow-Link, where they came from and which pages they used." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="platform_analytics">
      <VisitorsPage />
    </RequireModule>
  ),
});

type Ev = { occurred_at: string; session_id: string | null; path: string | null; referrer: string | null; device: string | null; country: string | null };

const RANGES = [
  { v: "week", l: "This week" },
  { v: "7", l: "Last 7 days" },
  { v: "30", l: "Last 30 days" },
  { v: "90", l: "Last 90 days" },
];

function startFor(r: string): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (r === "week") {
    const dow = (d.getDay() + 6) % 7; // Monday start
    d.setDate(d.getDate() - dow);
  } else d.setDate(d.getDate() - Number(r) + 1);
  return d;
}

function source(ref: string | null): string {
  if (!ref) return "Direct / bookmark";
  try {
    const h = new URL(ref).hostname.replace(/^www\./, "");
    if (typeof window !== "undefined" && h === window.location.hostname.replace(/^www\./, "")) return "Direct / bookmark";
    if (/google\./.test(h)) return "Google";
    if (/gm\.android|mail\.google/.test(h) || ref.startsWith("android-app://com.google.android.gm")) return "Gmail";
    if (/facebook|fb\./.test(h)) return "Facebook";
    if (/whatsapp|wa\.me/.test(h)) return "WhatsApp";
    if (/linkedin|lnkd/.test(h)) return "LinkedIn";
    if (/t\.co|twitter|x\.com/.test(h)) return "X / Twitter";
    if (/instagram/.test(h)) return "Instagram";
    return h;
  } catch {
    return ref.startsWith("android-app://com.google.android.gm") ? "Gmail" : "Other";
  }
}

const regionName = (c: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(c) ?? c;
  } catch {
    return c;
  }
};

function count<T>(rows: T[], key: (r: T) => string, uniq?: (r: T) => string) {
  const m = new Map<string, Set<string> | number>();
  for (const r of rows) {
    const k = key(r);
    if (uniq) {
      const s = (m.get(k) as Set<string>) ?? new Set<string>();
      s.add(uniq(r));
      m.set(k, s);
    } else m.set(k, ((m.get(k) as number) ?? 0) + 1);
  }
  return [...m.entries()]
    .map(([label, v]) => ({ label, n: typeof v === "number" ? v : v.size }))
    .sort((a, b) => b.n - a.n);
}

function ListCard({ title, desc, rows, unit }: { title: string; desc: string; rows: { label: string; n: number }[]; unit: string }) {
  const total = rows.reduce((a, r) => a + r.n, 0);
  return (
    <Card className="shadow-soft">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{desc}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No data yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{title}</TableHead>
                <TableHead className="text-right">{unit}</TableHead>
                <TableHead className="text-right">Share</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, 15).map((r) => (
                <TableRow key={r.label}>
                  <TableCell className="max-w-[220px] truncate font-medium">{r.label}</TableCell>
                  <TableCell className="text-right">{r.n.toLocaleString("en-ZA")}</TableCell>
                  <TableCell className="text-right text-muted-foreground">{total ? Math.round((r.n / total) * 100) : 0}%</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function VisitorsPage() {
  const [range, setRange] = useState("week");
  const from = useMemo(() => startFor(range), [range]);

  const q = useQuery({
    queryKey: ["site-visitors", range],
    queryFn: async () => {
      const out: Ev[] = [];
      for (let page = 0; page < 20; page++) {
        const { data, error } = await supabase
          .from("usage_events")
          .select("occurred_at,session_id,path,referrer,device,country")
          .eq("event_type", "page_view")
          .gte("occurred_at", from.toISOString())
          .order("occurred_at", { ascending: true })
          .range(page * 1000, page * 1000 + 999);
        if (error) throw error;
        out.push(...(data as Ev[]));
        if (!data || data.length < 1000) break;
      }
      return out;
    },
  });

  const s = useMemo(() => {
    const ev = q.data ?? [];
    const sid = (e: Ev) => e.session_id ?? e.occurred_at;
    // first event per visit carries the entry source/device/country
    const first = new Map<string, Ev>();
    for (const e of ev) if (!first.has(sid(e))) first.set(sid(e), e);
    const visits = [...first.values()];
    const days: { day: string; visits: number; views: number }[] = [];
    for (let d = new Date(from); d <= new Date(); d.setDate(d.getDate() + 1)) {
      const key = d.toLocaleDateString("en-CA");
      days.push({
        day: d.toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" }),
        visits: visits.filter((v) => new Date(v.occurred_at).toLocaleDateString("en-CA") === key).length,
        views: ev.filter((v) => new Date(v.occurred_at).toLocaleDateString("en-CA") === key).length,
      });
    }
    return {
      views: ev.length,
      visits: visits.length,
      perVisit: visits.length ? (ev.length / visits.length).toFixed(1) : "0",
      days,
      sources: count(visits, (v) => source(v.referrer)),
      pages: count(ev, (e) => e.path ?? "/"),
      devices: count(visits, (v) => (v.device ?? "unknown").replace(/^\w/, (c) => c.toUpperCase())),
      countries: count(visits.filter((v) => v.country), (v) => regionName(v.country!)),
    };
  }, [q.data, from]);

  return (
    <div className="space-y-6">
      <PageHeader title="Website visitors" description="Who visited Grow-Link, where they came from and which pages they used. Counts visitors who accepted cookies." />
      <div className="flex items-center gap-3">
        <Select value={range} onValueChange={setRange}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            {RANGES.map((r) => <SelectItem key={r.v} value={r.v}>{r.l}</SelectItem>)}
          </SelectContent>
        </Select>
        {q.isFetching ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : null}
      </div>
      {q.error ? <p className="text-sm text-destructive">Could not load visitors: {(q.error as Error).message}</p> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          ["Visits", s.visits.toLocaleString("en-ZA")],
          ["Page views", s.views.toLocaleString("en-ZA")],
          ["Pages per visit", s.perVisit],
        ].map(([l, v]) => (
          <Card key={l} className="shadow-soft">
            <CardContent className="p-4">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">{l}</p>
              <p className="mt-2 text-2xl font-semibold">{v}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="shadow-soft">
        <CardHeader className="pb-2"><CardTitle className="text-base">Visits per day</CardTitle></CardHeader>
        <CardContent className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={s.days}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="day" fontSize={11} />
              <YAxis allowDecimals={false} fontSize={11} />
              <RTooltip />
              <Bar dataKey="visits" name="Visits" fill="var(--primary)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="views" name="Page views" fill="var(--accent)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ListCard title="Where they came from" desc="Source of each visit" rows={s.sources} unit="Visits" />
        <ListCard title="Pages used" desc="Most viewed pages" rows={s.pages} unit="Views" />
        <ListCard title="Devices" desc="Device per visit" rows={s.devices} unit="Visits" />
        <ListCard title="Countries" desc="Recorded from today onwards" rows={s.countries} unit="Visits" />
      </div>
    </div>
  );
}
