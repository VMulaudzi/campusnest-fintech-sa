import { useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileSpreadsheet, FileText, Receipt } from "lucide-react";
import { toast } from "sonner";
import { formatZar } from "@/lib/reseller";
import { usePricing } from "@/lib/pricing";
import {
  availableMonths,
  buildStatement,
  exportStatementCSV,
  exportStatementPDF,
  monthKey,
  monthLabel,
  type StatementEntry,
} from "@/lib/reseller-statement";

/** Monthly statement with a per-earning-type commission breakdown and CSV/PDF export. */
export function ResellerStatementCard({
  entries,
  resellerName,
  loading,
}: {
  entries: StatementEntry[];
  resellerName: string;
  loading?: boolean;
}) {
  const prices = usePricing();
  const months = useMemo(() => {
    const list = availableMonths(entries);
    return list.length ? list : [monthKey(new Date())];
  }, [entries]);
  const [month, setMonth] = useState<string | null>(null);
  const active = month && months.includes(month) ? month : months[0];
  const statement = useMemo(
    () => buildStatement(entries, active, prices.data),
    [entries, active, prices.data],
  );

  const run = async (fn: () => void | Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      console.error(e);
      toast.error("The statement could not be generated.");
    }
  };

  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Receipt className="h-4 w-4" aria-hidden /> Monthly statement
          </CardTitle>
          <CardDescription>
            Commission breakdown for {statement.monthLabel}, including GST / VAT where it applies.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={active} onValueChange={setMonth}>
            <SelectTrigger className="w-[180px]" aria-label="Statement month">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {months.map((m) => (
                <SelectItem key={m} value={m}>
                  {monthLabel(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            disabled={loading || !statement.lines.length}
            onClick={() => void run(() => exportStatementCSV(statement, resellerName))}
          >
            <FileSpreadsheet className="mr-2 h-4 w-4" aria-hidden /> CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={loading || !statement.lines.length}
            onClick={() => void run(() => exportStatementPDF(statement, resellerName))}
          >
            <FileText className="mr-2 h-4 w-4" aria-hidden /> PDF
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {!statement.lines.length ? (
          <p className="text-sm text-muted-foreground">No earnings recorded for this month yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <caption className="sr-only">
                Reseller commission breakdown for {statement.monthLabel}
              </caption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Earning type</TableHead>
                  <TableHead scope="col">Items</TableHead>
                  <TableHead scope="col">Unit price</TableHead>
                  <TableHead scope="col">Charged to providers</TableHead>
                  <TableHead scope="col">Your share</TableHead>
                  <TableHead scope="col">Commission</TableHead>
                  <TableHead scope="col">GST / VAT</TableHead>
                  <TableHead scope="col">Payable</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {statement.lines.map((line) => (
                  <TableRow key={line.kind}>
                    <TableCell>{line.label}</TableCell>
                    <TableCell>{line.count}</TableCell>
                    <TableCell>{formatZar(line.unitCents)}</TableCell>
                    <TableCell>{formatZar(line.chargedCents)}</TableCell>
                    <TableCell>{Math.round((line.rate ?? 0) * 100)}%</TableCell>
                    <TableCell>{formatZar(line.commissionCents)}</TableCell>
                    <TableCell>{formatZar(line.taxCents)}</TableCell>
                    <TableCell className="font-medium">{formatZar(line.payableCents)}</TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell className="font-semibold">Total</TableCell>
                  <TableCell className="font-semibold">{statement.totals.count}</TableCell>
                  <TableCell />
                  <TableCell className="font-semibold">{formatZar(statement.totals.charged)}</TableCell>
                  <TableCell />
                  <TableCell className="font-semibold">{formatZar(statement.totals.commission)}</TableCell>
                  <TableCell className="font-semibold">{formatZar(statement.totals.tax)}</TableCell>
                  <TableCell className="font-semibold">{formatZar(statement.totals.payable)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
