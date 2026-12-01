import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { ExternalLink, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadCSV } from "@/lib/table-export";
import { getNoiDrilldown, type DrilldownResult } from "@/lib/noi-drilldown.functions";

export type DrilldownScope = {
  title: string;
  subtitle?: string;
  months: string[];
  category?: string;
  direction?: "income" | "expense";
};

const money = (v: number | null | undefined) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

export function NoiDrilldownDialog({
  scope,
  accommodationId,
  onOpenChange,
}: {
  scope: DrilldownScope | null;
  accommodationId?: string;
  onOpenChange: (open: boolean) => void;
}) {
  const fn = useServerFn(getNoiDrilldown);
  const q = useQuery({
    queryKey: ["noi-drilldown", accommodationId ?? "all", scope?.months.join(","), scope?.category ?? "", scope?.direction ?? ""],
    enabled: !!scope,
    queryFn: async () =>
      (await fn({
        data: {
          accommodationId,
          months: scope?.months ?? [],
          category: scope?.category,
          direction: scope?.direction,
        },
      })) as DrilldownResult,
  });

  const d = q.data;

  return (
    <Dialog open={!!scope} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{scope?.title ?? "Underlying records"}</DialogTitle>
          <DialogDescription>
            {scope?.subtitle ?? "Rent invoices, maintenance job costs and captured entries behind this figure."}
          </DialogDescription>
        </DialogHeader>

        {q.isPending && (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading underlying records…
          </div>
        )}
        {q.error && <p className="py-6 text-sm text-destructive">{(q.error as Error).message}</p>}

        {d && (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Income counted" value={money(d.totals.income)} />
              <Stat label="Expenses counted" value={money(d.totals.expense)} />
              <Stat label="NOI" value={money(d.totals.noi)} />
            </div>

            <section className="space-y-2">
              <Header
                title={`Rent invoices (${d.invoices.length})`}
                link={<Link to="/admin/invoices" className="inline-flex items-center gap-1 text-sm text-primary underline underline-offset-2">Open invoices <ExternalLink className="h-3 w-3" /></Link>}
                onExport={
                  d.invoices.length
                    ? () =>
                        downloadCSV("noi-invoices", d.invoices, [
                          { header: "Reference", value: (r) => r.reference ?? r.id },
                          { header: "Student", value: (r) => r.student },
                          { header: "Building", value: (r) => r.building },
                          { header: "Period", value: (r) => r.periodMonth },
                          { header: "Amount", value: (r) => r.amount },
                          { header: "Paid", value: (r) => r.amountPaid },
                          { header: "Counted as income", value: (r) => r.counted },
                          { header: "Status", value: (r) => r.status },
                        ])
                    : undefined
                }
              />
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Reference</TableHead><TableHead>Student</TableHead><TableHead>Building</TableHead>
                    <TableHead>Period</TableHead><TableHead>Status</TableHead>
                    <TableHead className="text-right">Counted</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.invoices.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell className="font-medium">{i.reference ?? i.id.slice(0, 8)}</TableCell>
                      <TableCell>{i.student}</TableCell>
                      <TableCell>{i.building}</TableCell>
                      <TableCell>{i.periodMonth}</TableCell>
                      <TableCell><Badge variant="secondary" className="capitalize">{i.status.replace("_", " ")}</Badge></TableCell>
                      <TableCell className="text-right">{money(i.counted)}</TableCell>
                    </TableRow>
                  ))}
                  {!d.invoices.length && (
                    <TableRow><TableCell colSpan={6} className="text-muted-foreground">No rent invoices contributed here.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </section>

            <section className="space-y-2">
              <Header
                title={`Maintenance job costs (${d.maintenance.length})`}
                link={<Link to="/admin/maintenance" className="inline-flex items-center gap-1 text-sm text-primary underline underline-offset-2">Open maintenance <ExternalLink className="h-3 w-3" /></Link>}
                onExport={
                  d.maintenance.length
                    ? () =>
                        downloadCSV("noi-maintenance-costs", d.maintenance, [
                          { header: "Job", value: (r) => r.title },
                          { header: "Building", value: (r) => r.building },
                          { header: "Category", value: (r) => r.category },
                          { header: "Date", value: (r) => r.dated },
                          { header: "Status", value: (r) => r.status },
                          { header: "Final cost", value: (r) => r.cost },
                        ])
                    : undefined
                }
              />
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Job</TableHead><TableHead>Building</TableHead><TableHead>Category</TableHead>
                    <TableHead>Date</TableHead><TableHead className="text-right">Final cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.maintenance.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="max-w-64 truncate font-medium">{m.title}</TableCell>
                      <TableCell>{m.building}</TableCell>
                      <TableCell className="capitalize">{m.category}</TableCell>
                      <TableCell>{m.dated}</TableCell>
                      <TableCell className="text-right">{money(m.cost)}</TableCell>
                    </TableRow>
                  ))}
                  {!d.maintenance.length && (
                    <TableRow><TableCell colSpan={5} className="text-muted-foreground">No maintenance costs contributed here.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </section>

            <section className="space-y-2">
              <Header title={`Captured entries (${d.entries.length})`} />
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead><TableHead>Building</TableHead><TableHead>Type</TableHead>
                    <TableHead>Category</TableHead><TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.entries.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell>{e.entryDate}</TableCell>
                      <TableCell>{e.building}</TableCell>
                      <TableCell><Badge variant={e.direction === "income" ? "default" : "secondary"} className="capitalize">{e.direction}</Badge></TableCell>
                      <TableCell className="capitalize">{e.category}</TableCell>
                      <TableCell className="text-right">{money(e.amount)}</TableCell>
                    </TableRow>
                  ))}
                  {!d.entries.length && (
                    <TableRow><TableCell colSpan={5} className="text-muted-foreground">No captured entries contributed here.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-muted/30 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
    </div>
  );
}

function Header({ title, link, onExport }: { title: string; link?: React.ReactNode; onExport?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      <div className="flex items-center gap-3">
        {onExport && <Button variant="outline" size="sm" onClick={onExport}>Export CSV</Button>}
        {link}
      </div>
    </div>
  );
}
