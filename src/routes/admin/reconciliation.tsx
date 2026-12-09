import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, Scale } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

export const Route = createFileRoute("/admin/reconciliation")({
  head: () => ({
    meta: [
      { title: "Income vs expenditure reconciliation — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Reconciliation flags raised automatically when maintenance jobs are closed and posted to the ledger.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type FlagRow = {
  id: string;
  scope: "institution" | "student";
  status: string;
  reason: string | null;
  income_amount: number;
  expenditure_amount: number;
  variance_amount: number;
  created_at: string;
  maintenance_requests: {
    title: string;
    completed_by_name: string | null;
    final_cost: number | null;
  } | null;
  accommodations: { name: string } | null;
  universities: { name: string } | null;
  students: {
    first_name: string | null;
    last_name: string | null;
    student_number: string | null;
  } | null;
};

const money = (v: number | null | undefined) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Page() {
  const qc = useQueryClient();
  const [scope, setScope] = useState<"all" | "institution" | "student">("all");

  const flagsQ = useQuery({
    queryKey: ["reconciliation-flags"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reconciliation_flags")
        .select(
          "id, scope, status, reason, income_amount, expenditure_amount, variance_amount, created_at, maintenance_requests(title, completed_by_name, final_cost), accommodations(name), universities(name), students(first_name, last_name, student_number)",
        )
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as unknown as FlagRow[];
    },
  });

  const rows = useMemo(
    () => (flagsQ.data ?? []).filter((r) => scope === "all" || r.scope === scope),
    [flagsQ.data, scope],
  );

  const totals = useMemo(() => {
    const open = rows.filter((r) => r.status === "open" || r.status === "reviewing");
    return {
      open: open.length,
      expenditure: rows.reduce((s, r) => s + Number(r.expenditure_amount ?? 0), 0),
      income: rows.reduce((s, r) => s + Number(r.income_amount ?? 0), 0),
    };
  }, [rows]);

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { data: userRes } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("reconciliation_flags")
        .update({
          status,
          resolved_at: status === "reconciled" ? new Date().toISOString() : null,
          resolved_by: status === "reconciled" ? (userRes.user?.id ?? null) : null,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reconciliation-flags"] });
      toast.success("Reconciliation flag updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const partyOf = (r: FlagRow) =>
    r.scope === "institution"
      ? (r.universities?.name ?? r.accommodations?.name ?? "Residence")
      : [r.students?.first_name, r.students?.last_name].filter(Boolean).join(" ") ||
        r.students?.student_number ||
        "Student";

  return (
    <div>
      <PageHeader
        title="Income vs expenditure reconciliation"
        description="Flags raised automatically when a maintenance job is approved and its provider cost is posted to the ledger."
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">Open flags</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{totals.open}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">Flagged expenditure</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{money(totals.expenditure)}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">Matched income</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{money(totals.income)}</CardContent>
        </Card>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Tabs value={scope} onValueChange={(v) => setScope(v as typeof scope)}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="institution">Institutions</TabsTrigger>
            <TabsTrigger value="student">Students</TabsTrigger>
          </TabsList>
        </Tabs>
        <Button
          variant="outline"
          onClick={() =>
            downloadCSV<FlagRow>("reconciliation-flags", rows, [
              { header: "Raised", value: (r) => new Date(r.created_at).toLocaleString() },
              { header: "Scope", value: (r) => r.scope },
              { header: "Party", value: (r) => partyOf(r) },
              { header: "Residence", value: (r) => r.accommodations?.name ?? "" },
              { header: "Job", value: (r) => r.maintenance_requests?.title ?? "" },
              {
                header: "Technician",
                value: (r) => r.maintenance_requests?.completed_by_name ?? "",
              },
              { header: "Income", value: (r) => Number(r.income_amount).toFixed(2) },
              { header: "Expenditure", value: (r) => Number(r.expenditure_amount).toFixed(2) },
              { header: "Variance", value: (r) => Number(r.variance_amount).toFixed(2) },
              { header: "Status", value: (r) => r.status },
            ])
          }
        >
          Export CSV
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {flagsQ.isLoading ? (
            <div className="flex justify-center p-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : rows.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No reconciliation flags yet. They appear automatically when a maintenance job is
              approved and closed.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Scope</TableHead>
                  <TableHead>Party</TableHead>
                  <TableHead>Job &amp; technician</TableHead>
                  <TableHead className="text-right">Income</TableHead>
                  <TableHead className="text-right">Expenditure</TableHead>
                  <TableHead className="text-right">Variance</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        <Scale className="mr-1 h-3 w-3" /> {r.scope}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{partyOf(r)}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.accommodations?.name ?? "—"}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>{r.maintenance_requests?.title ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.maintenance_requests?.completed_by_name || "Technician not recorded"}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">{money(r.income_amount)}</TableCell>
                    <TableCell className="text-right">{money(r.expenditure_amount)}</TableCell>
                    <TableCell
                      className={`text-right font-medium ${Number(r.variance_amount) < 0 ? "text-destructive" : ""}`}
                    >
                      {money(r.variance_amount)}
                    </TableCell>
                    <TableCell>
                      {r.status === "reconciled" ? (
                        <Badge className="bg-success-soft text-success-ink">
                          <CheckCircle2 className="mr-1 h-3 w-3" /> Reconciled
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="capitalize">
                          <AlertTriangle className="mr-1 h-3 w-3" /> {r.status}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.status === "reconciled" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setStatus.mutate({ id: r.id, status: "open" })}
                        >
                          Re-open
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => setStatus.mutate({ id: r.id, status: "reconciled" })}
                          disabled={setStatus.isPending}
                        >
                          Mark reconciled
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
