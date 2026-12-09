import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Loader2, Receipt } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { saveSheet } from "@/lib/workbook-download";
import { getMyPaymentStatement } from "@/lib/pay-payments.functions";

const zar = (v: number) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A student's own proof of payment: what was paid, what was deducted and when it settled. */
export function StudentPaymentStatement() {
  const load = useServerFn(getMyPaymentStatement);
  const q = useQuery({
    queryKey: ["my-payment-statement"],
    queryFn: () => load({ data: undefined as never }),
  });

  const lines = q.data?.lines ?? [];
  const totals = q.data?.totals;

  const download = () => {
    const rows: (string | number | null)[][] = [
      ["Grow-Link Pay — proof of payment statement"],
      ["Generated", new Date().toLocaleString("en-ZA")],
      [],
      [
        "Date",
        "Funder",
        "Category",
        "Period",
        "Gross",
        "Fee",
        "Net paid to me",
        "Status",
        "Settlement",
        "Reference",
      ],
      ...lines.map((l) => [
        new Date(l.date).toLocaleDateString("en-ZA"),
        l.funder ?? "",
        l.category,
        l.periodMonth ?? "",
        l.gross,
        l.fee,
        l.net,
        l.status,
        l.settlementStatus,
        l.reference ?? "",
      ]),
      [],
      ["Totals", "", "", "", totals?.gross ?? 0, totals?.fee ?? 0, totals?.net ?? 0],
      [],
      ["Payment history"],
      ["Reference", "When", "Step", "Detail"],
      ...lines.flatMap((l) =>
        l.history.map((h) => [
          l.reference ?? "",
          new Date(h.at).toLocaleString("en-ZA"),
          h.action,
          h.detail ?? "",
        ]),
      ),
    ];
    saveSheet(rows, "my-grow-link-pay-statement.xlsx", "Statement");
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Receipt className="h-4 w-4" /> Proof of payment
          </CardTitle>
          <CardDescription>
            Every allowance paid to you, what was deducted and when the bank settled it. Download it
            as an Excel file for your funder or landlord.
          </CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={download} disabled={lines.length === 0}>
          <Download className="mr-1 h-3.5 w-3.5" /> Download
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        {q.isLoading ? (
          <div className="flex justify-center p-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : lines.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            No payments have been released to you yet. They appear here as soon as your funder
            releases one.
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Funder</TableHead>
                  <TableHead>What for</TableHead>
                  <TableHead className="text-right">Gross</TableHead>
                  <TableHead className="text-right">Fee</TableHead>
                  <TableHead className="text-right">Paid to me</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell>{new Date(l.date).toLocaleDateString()}</TableCell>
                    <TableCell>{l.funder ?? "—"}</TableCell>
                    <TableCell className="capitalize">
                      {l.category} · {l.periodMonth ?? "—"}
                    </TableCell>
                    <TableCell className="text-right">{zar(l.gross)}</TableCell>
                    <TableCell className="text-right">{zar(l.fee)}</TableCell>
                    <TableCell className="text-right font-medium">{zar(l.net)}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {l.settlementStatus.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="border-t p-4 text-sm text-muted-foreground">
              Total paid to you {zar(totals?.settled ?? 0)} · fees {zar(totals?.fee ?? 0)}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
