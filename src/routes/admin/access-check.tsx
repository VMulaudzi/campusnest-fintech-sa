import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, XCircle } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { InstitutionLoadStatus, useInstitutions } from "@/components/institution-picker";

export const Route = createFileRoute("/admin/access-check")({
  head: () => ({
    meta: [
      { title: "Data access check — Grow-Link Admin" },
      {
        name: "description",
        content:
          "One-click check that signed-in users can read every core Grow-Link table, with a pass/fail report.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

/** Tables the admin app depends on for lists, pickers and reports. */
const TABLES = [
  "universities",
  "campuses",
  "accommodations",
  "rooms",
  "students",
  "applications",
  "allocations",
  "maintenance_requests",
  "invoices",
  "rent_payments",
  "university_credits",
  "platform_pricing",
  "payment_requests",
  "resellers",
  "reseller_commissions",
  "funders",
  "bursaries",
  "opportunities",
  "accreditation_applications",
  "user_roles",
] as const;

type Result = {
  table: string;
  ok: boolean;
  rows: number | null;
  ms: number;
  code?: string | null;
  message?: string | null;
  hint?: string | null;
};

function Page() {
  const institutions = useInstitutions();
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(false);
  const [ranAt, setRanAt] = useState<string | null>(null);

  const run = async () => {
    setRunning(true);
    setResults([]);
    const out: Result[] = [];
    for (const table of TABLES) {
      const started = Date.now();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { count, error } = await (supabase.from(table as any) as any)
        // Some tables expose only safe columns (e.g. universities), so count by id.
        .select("id", { count: "exact", head: true });
      out.push({
        table,
        ok: !error,
        rows: count ?? null,
        ms: Date.now() - started,
        code: error?.code ?? null,
        message: error?.message ?? null,
        hint: error?.hint ?? null,
      });
      setResults([...out]);
    }
    setRanAt(new Date().toISOString());
    setRunning(false);
  };

  const failures = results.filter((r) => !r.ok);
  const empties = results.filter((r) => r.ok && (r.rows ?? 0) === 0);

  return (
    <div>
      <PageHeader
        title="Data access check"
        description="Confirms that signed-in users can read the tables the admin app relies on — starting with the institutions list."
      />

      <Card className="mb-4">
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle className="text-base">Institutions list</CardTitle>
          <Button size="sm" onClick={run} disabled={running}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${running ? "animate-spin" : ""}`} aria-hidden="true" />
            {running ? "Checking…" : "Run the check"}
          </Button>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            {institutions.data?.length
              ? `${institutions.data.length} institutions can be selected right now.`
              : "No institutions could be loaded."}
          </p>
          <InstitutionLoadStatus
            isFetching={institutions.isFetching}
            showLog
            onRetry={() => {
              void institutions.refetch();
            }}
          />
        </CardContent>
      </Card>

      {results.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {failures.length === 0 ? "All checks passed" : `${failures.length} of ${results.length} checks failed`}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {failures.length > 0 && (
              <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                <p className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Read access is missing
                </p>
                <p className="mt-1 text-destructive/90">
                  Ask us to restore access for these lists: {failures.map((f) => f.table).join(", ")}.
                </p>
              </div>
            )}
            {failures.length === 0 && empties.length > 0 && (
              <p className="text-sm text-muted-foreground">
                Everything is readable. These lists are simply still empty: {empties.map((e) => e.table).join(", ")}.
              </p>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2">List</th>
                    <th className="py-2">Result</th>
                    <th className="py-2">Records</th>
                    <th className="py-2">Time</th>
                    <th className="py-2">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r) => (
                    <tr key={r.table} className="border-b last:border-0">
                      <td className="py-2 font-medium">{r.table}</td>
                      <td className="py-2">
                        {r.ok ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Pass
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-destructive">
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Fail
                          </span>
                        )}
                      </td>
                      <td className="py-2">{r.rows ?? "—"}</td>
                      <td className="py-2">{r.ms}ms</td>
                      <td className="py-2 text-xs text-muted-foreground">
                        {r.ok ? "" : `${r.code ?? ""} ${r.message ?? ""} ${r.hint ?? ""}`.trim()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {ranAt && (
              <p className="text-xs text-muted-foreground">
                Last run {new Date(ranAt).toLocaleString("en-ZA")}.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
