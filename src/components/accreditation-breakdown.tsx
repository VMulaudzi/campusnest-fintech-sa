import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, Download, Minus, Paperclip, Printer, XCircle } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  currentPerResidence,
  outcomeOf,
  OUTCOME_LABEL,
  saToday,
  type OutcomeApp,
  type OutcomeKey,
} from "@/lib/accreditation-outcomes";
import {
  cellFor,
  categoryLabel,
  requirementText,
  sortRequirements,
  tally,
  type Cell,
  type Item,
  type Requirement,
  type Wifi,
} from "@/lib/accreditation-breakdown";
import type { ItemStatus } from "@/lib/accreditation-ratios";

const db = supabase;
type App = OutcomeApp & {
  student_count: number | null;
  num_students: number | null;
  accommodations: { name: string } | null;
};

const OUTCOME_TONE: Record<OutcomeKey, string> = {
  accredited: "bg-success-soft text-success-soft-foreground",
  conditional: "bg-warning-soft text-warning-soft-foreground",
  rejected: "bg-destructive/10 text-destructive",
  expired: "bg-destructive/10 text-destructive",
  in_progress: "bg-muted text-muted-foreground",
};

function StatusIcon({ s, className = "h-4 w-4" }: { s: ItemStatus; className?: string }) {
  if (s === "compliant")
    return <CheckCircle2 className={`${className} text-success-ink`} aria-label="Met" />;
  if (s === "non_compliant")
    return <XCircle className={`${className} text-destructive`} aria-label="Not met" />;
  if (s === "not_applicable")
    return <Minus className={`${className} text-muted-foreground`} aria-label="Not applicable" />;
  return <Clock className={`${className} text-muted-foreground`} aria-label="Pending" />;
}

const short = (s: string) => s.replace(/^\[Demo\]\s*/, "");

/** Every accreditation item (certificates, NSFAS ratios, safety & security, rooms, Wi-Fi…) per residence, side by side. */
export function AccreditationBreakdown({ accIds }: { accIds: string[] }) {
  const [res, setRes] = useState("all");
  const [cat, setCat] = useState("all");
  const [onlyFails, setOnlyFails] = useState(false);

  const q = useQuery({
    enabled: accIds.length > 0,
    queryKey: ["accreditation-breakdown", accIds],
    queryFn: async () => {
      const a = await db
        .from("accreditation_applications")
        .select(
          "id, accommodation_id, status, pass_status, total_score, star_rating, decision_at, valid_until, updated_at, created_at, student_count, num_students, accommodations(name)",
        )
        .in("accommodation_id", accIds);
      if (a.error) throw a.error;
      const apps = currentPerResidence((a.data ?? []) as App[]) as App[];
      const ids = apps.map((x) => x.id);
      if (!ids.length)
        return {
          apps,
          items: [] as Item[],
          reqs: [] as Requirement[],
          wifi: [] as Wifi[],
          docs: new Map<string, number>(),
        };
      const [it, wf, dc] = await Promise.all([
        db
          .from("accreditation_checklist_items")
          .select("application_id, requirement_id, status, provided_value, evidence_note")
          .in("application_id", ids),
        db
          .from("accreditation_wifi_tests")
          .select("application_id, point_no, location, download_mbps")
          .in("application_id", ids),
        db
          .from("accreditation_documents")
          .select("application_id, requirement_id")
          .in("application_id", ids)
          .not("requirement_id", "is", null),
      ]);
      if (it.error) throw it.error;
      const reqIds = [...new Set(((it.data ?? []) as Item[]).map((i) => i.requirement_id))];
      const rq = await db
        .from("accreditation_requirements")
        .select(
          "id, category, title, answer_type, is_mandatory, ratio_students_per_unit, min_value, unit_label, sort_order, active",
        )
        .in("id", reqIds);
      if (rq.error) throw rq.error;
      const docs = new Map<string, number>();
      for (const d of (dc.data ?? []) as { application_id: string; requirement_id: string }[])
        docs.set(
          `${d.application_id}|${d.requirement_id}`,
          (docs.get(`${d.application_id}|${d.requirement_id}`) ?? 0) + 1,
        );
      return {
        apps,
        items: (it.data ?? []) as Item[],
        wifi: (wf.data ?? []) as Wifi[],
        docs,
        reqs: sortRequirements(
          ((rq.data ?? []) as (Requirement & { active: boolean })[]).filter((r) => r.active),
        ),
      };
    },
  });

  const view = useMemo(() => {
    if (!q.data) return null;
    const today = saToday();
    const cols = q.data.apps
      .map((a) => ({
        app: a,
        name: a.accommodations?.name ?? "Residence",
        outcome: outcomeOf(a, today),
        students: a.student_count ?? a.num_students ?? null,
      }))
      .sort((x, y) => x.name.localeCompare(y.name));
    const itemMap = new Map(
      q.data.items.map((i) => [`${i.application_id}|${i.requirement_id}`, i]),
    );
    const grid = new Map<string, Cell>();
    for (const r of q.data.reqs)
      for (const c of cols) {
        grid.set(
          `${c.app.id}|${r.id}`,
          cellFor(
            r,
            itemMap.get(`${c.app.id}|${r.id}`),
            c.students,
            q.data.wifi.filter((w) => w.application_id === c.app.id),
          ),
        );
      }
    const categories = [...new Set(q.data.reqs.map((r) => r.category))];
    return { cols, grid, categories, reqs: q.data.reqs };
  }, [q.data]);

  if (accIds.length === 0) return null;
  if (q.isLoading || !view) return <Skeleton className="h-96 w-full" />;
  if (q.error)
    return (
      <p className="text-sm text-destructive">
        Could not load the accreditation breakdown: {(q.error as Error).message}
      </p>
    );

  const cols = res === "all" ? view.cols : view.cols.filter((c) => c.app.accommodation_id === res);
  const cell = (appId: string, reqId: string) => view.grid.get(`${appId}|${reqId}`)!;
  const rowsFor = (category: string) =>
    view.reqs.filter(
      (r) =>
        r.category === category &&
        (!onlyFails || cols.some((c) => cell(c.app.id, r.id).status === "non_compliant")),
    );
  const shownCats = view.categories.filter((c) => cat === "all" || c === cat);

  const downloadCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = [
      "Area",
      "Item",
      "Mandatory",
      "Standard",
      ...cols.flatMap((c) => [`${c.name} result`, `${c.name} detail`]),
    ];
    const lines = shownCats.flatMap((k) =>
      rowsFor(k).map((r) =>
        [
          categoryLabel(k),
          r.title,
          r.is_mandatory ? "Yes" : "No",
          requirementText(r),
          ...cols.flatMap((c) => {
            const x = cell(c.app.id, r.id);
            return [x.label, [x.value, x.detail].filter(Boolean).join(" — ")];
          }),
        ]
          .map(esc)
          .join(","),
      ),
    );
    const blob = new Blob([[head.map(esc).join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download =
      res === "all"
        ? "accreditation-breakdown-all-residences.csv"
        : `${short(cols[0]?.name ?? "residence").replace(/[^\w]+/g, "-")}-accreditation-breakdown.csv`;
    a.click();
  };

  return (
    <Card id="accreditation-breakdown" className="min-w-0 scroll-mt-4 shadow-soft">
      <CardHeader className="gap-3 pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">Full accreditation breakdown — every item</CardTitle>
            <CardDescription>
              Certificates, NSFAS facility ratios, safety & security, room sizes and furniture,
              Wi-Fi at 4 points and more — what each residence met, missed or still has to show.
            </CardDescription>
          </div>
          <div className="flex gap-2 print:hidden">
            <Button size="sm" variant="outline" onClick={downloadCsv}>
              <Download className="mr-1 h-4 w-4" />
              Download CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => window.print()}>
              <Printer className="mr-1 h-4 w-4" />
              Print
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 print:hidden">
          <Select value={res} onValueChange={setRes}>
            <SelectTrigger className="w-64" aria-label="Residence">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Compare all residences</SelectItem>
              {view.cols.map((c) => (
                <SelectItem key={c.app.id} value={c.app.accommodation_id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={cat} onValueChange={setCat}>
            <SelectTrigger className="w-60" aria-label="Area">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All areas</SelectItem>
              {view.categories.map((c) => (
                <SelectItem key={c} value={c}>
                  {categoryLabel(c)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            <Switch id="only-fails" checked={onlyFails} onCheckedChange={setOnlyFails} />
            <Label htmlFor="only-fails" className="text-sm">
              Only items not met
            </Label>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {view.cols.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No accreditations on record for these residences yet.
          </p>
        ) : (
          <>
            {/* Area summary */}
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {view.categories.map((k) => {
                const t = tally(
                  cols.flatMap((c) =>
                    view.reqs.filter((r) => r.category === k).map((r) => cell(c.app.id, r.id)),
                  ),
                );
                const pct = t.total ? Math.round((t.met / t.total) * 100) : 0;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setCat(cat === k ? "all" : k)}
                    className={`rounded-lg border p-3 text-left transition-colors hover:bg-accent/40 ${cat === k ? "border-primary ring-1 ring-primary" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2 text-xs font-medium">
                      <span>{categoryLabel(k)}</span>
                      {t.notMet > 0 && (
                        <Badge
                          variant="destructive"
                          className="h-5 shrink-0 whitespace-nowrap px-1.5 text-[10px]"
                        >
                          {t.notMet} not met
                        </Badge>
                      )}
                    </div>
                    <div className="mt-1 font-serif text-xl">{t.total ? `${pct}%` : "—"}</div>
                    <Progress value={pct} className="mt-1 h-1.5" />
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      {t.met} of {t.total} assessed met{t.pending ? ` · ${t.pending} pending` : ""}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Matrix */}
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="sticky left-0 z-10 min-w-56 bg-muted p-3 text-left font-medium">
                      Item & standard
                    </th>
                    {cols.map((c) => {
                      const t = tally(view.reqs.map((r) => cell(c.app.id, r.id)));
                      return (
                        <th key={c.app.id} className="min-w-40 p-3 text-left align-top font-medium">
                          <button
                            type="button"
                            className="text-left hover:underline"
                            onClick={() => setRes(res === "all" ? c.app.accommodation_id : "all")}
                          >
                            {short(c.name)}
                          </button>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${OUTCOME_TONE[c.outcome]}`}
                            >
                              {OUTCOME_LABEL[c.outcome]}
                            </span>
                            {c.app.total_score != null && (
                              <span className="text-[11px] text-muted-foreground">
                                {Number(c.app.total_score).toFixed(1)}%
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                            {t.total ? `${t.met}/${t.total} met` : "Not assessed yet"} ·{" "}
                            {c.students ?? "?"} students
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {shownCats.map((k) => {
                    const rows = rowsFor(k);
                    if (!rows.length) return null;
                    return (
                      <Fragment key={k}>
                        <tr className="border-b bg-primary/5">
                          <td className="sticky left-0 z-10 bg-secondary p-2 pl-3 text-xs font-semibold uppercase tracking-wide">
                            {categoryLabel(k)}
                          </td>
                          {cols.map((c) => {
                            const t = tally(
                              view.reqs
                                .filter((r) => r.category === k)
                                .map((r) => cell(c.app.id, r.id)),
                            );
                            return (
                              <td key={c.app.id} className="p-2 text-xs text-muted-foreground">
                                {t.total ? `${t.met}/${t.total} met` : "—"}
                                {t.notMet ? (
                                  <span className="ml-1 font-semibold text-destructive">
                                    · {t.notMet} not met
                                  </span>
                                ) : null}
                              </td>
                            );
                          })}
                        </tr>
                        {rows.map((r) => (
                          <tr key={r.id} className="border-b align-top last:border-0">
                            <td className="sticky left-0 z-10 bg-card p-3">
                              <div className="font-medium">{r.title}</div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                                {r.is_mandatory && (
                                  <Badge
                                    variant="outline"
                                    className="h-4 border-destructive/40 px-1 text-[10px] text-destructive"
                                  >
                                    Mandatory
                                  </Badge>
                                )}
                                <span>{requirementText(r)}</span>
                              </div>
                            </td>
                            {cols.map((c) => {
                              const x = cell(c.app.id, r.id);
                              const docs = q.data!.docs.get(`${c.app.id}|${r.id}`) ?? 0;
                              return (
                                <td
                                  key={c.app.id}
                                  className={`p-3 ${x.status === "non_compliant" ? "bg-destructive/5" : ""}`}
                                  title={x.detail ?? undefined}
                                >
                                  <div className="flex items-center gap-1.5 font-medium">
                                    <StatusIcon s={x.status} />
                                    {x.label}
                                    {docs > 0 && (
                                      <span className="ml-auto inline-flex items-center text-[11px] font-normal text-muted-foreground">
                                        <Paperclip className="h-3 w-3" />
                                        {docs}
                                      </span>
                                    )}
                                  </div>
                                  {x.value && <div className="mt-0.5 text-xs">{x.value}</div>}
                                  {res !== "all" && x.detail && (
                                    <div className="mt-1 text-xs text-muted-foreground">
                                      {x.detail}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              Ratios, room sizes and Wi-Fi are calculated from what the inspector counted or
              measured, using each residence's student number. Pick one residence to see every
              count, measurement, Wi-Fi point and inspector note.{" "}
              <Paperclip className="inline h-3 w-3" /> = evidence documents on file.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
