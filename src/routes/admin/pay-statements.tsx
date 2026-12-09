import { Fragment, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronRight, Download, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { downloadCSV } from "@/lib/table-export";
import { saveSheet } from "@/lib/workbook-download";
import { getPayStatements, type StatementLine } from "@/lib/pay-payments.functions";

export const Route = createFileRoute("/admin/pay-statements")({
  head: () => ({
    meta: [
      { title: "Payment statements & reconciliation — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Funder, institution and student statements showing gross, fee, net, settlement status and the full audit history of every payment.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const money = (v: number) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ANY = "any";

function Page() {
  const load = useServerFn(getPayStatements);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [funderId, setFunderId] = useState(ANY);
  const [universityId, setUniversityId] = useState(ANY);
  const [accountId, setAccountId] = useState(ANY);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const q = useQuery({
    queryKey: ["pay-statements", from, to, funderId, universityId, accountId],
    queryFn: () =>
      load({
        data: {
          from: from || null,
          to: to || null,
          funderId: funderId === ANY ? null : funderId,
          universityId: universityId === ANY ? null : universityId,
          accountId: accountId === ANY ? null : accountId,
        },
      }),
  });

  const report = q.data;
  const lines = report?.lines ?? [];

  const exportExcel = () => {
    const rows: (string | number | null)[][] = [
      [
        "Date",
        "Student",
        "Student number",
        "Funder",
        "Institution",
        "Category",
        "Period",
        "Gross",
        "Fee rate %",
        "Fee",
        "Fee payer",
        "Net",
        "Status",
        "Settlement",
        "Reference",
        "Escrow account",
      ],
      ...lines.map((l) => [
        new Date(l.date).toLocaleString("en-ZA"),
        l.student,
        l.studentNumber ?? "",
        l.funder ?? "",
        l.university ?? "",
        l.category,
        l.periodMonth ?? "",
        l.gross,
        l.feeRate,
        l.fee,
        l.feePayer,
        l.net,
        l.status,
        l.settlementStatus,
        l.reference ?? "",
        l.account ?? "",
      ]),
      [],
      [
        "Totals",
        "",
        "",
        "",
        "",
        "",
        "",
        report?.totals.gross ?? 0,
        "",
        report?.totals.fee ?? 0,
        "",
        report?.totals.net ?? 0,
      ],
      [],
      ["Audit history"],
      ["Payment", "Student", "When", "Action", "Detail", "By"],
      ...lines.flatMap((l) =>
        l.history.map((h) => [
          l.reference ?? l.id,
          l.student,
          new Date(h.at).toLocaleString("en-ZA"),
          h.action,
          h.detail ?? "",
          h.by ?? "",
        ]),
      ),
    ];
    saveSheet(rows, "grow-link-pay-statement.xlsx", "Statement");
  };

  return (
    <div>
      <PageHeader
        title="Payment statements & reconciliation"
        description="Filter by funder, institution or escrow account. Every line shows gross, fee, net and settlement status, with the full audit history behind it."
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor="from" className="text-xs">
            From
          </Label>
          <Input
            id="from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="h-9 w-40"
          />
        </div>
        <div>
          <Label htmlFor="to" className="text-xs">
            To
          </Label>
          <Input
            id="to"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="h-9 w-40"
          />
        </div>
        <div className="w-52">
          <Label className="text-xs">Funder</Label>
          <Select value={funderId} onValueChange={setFunderId}>
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>All funders</SelectItem>
              {(report?.options.funders ?? []).map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-56">
          <Label className="text-xs">Institution</Label>
          <Select value={universityId} onValueChange={setUniversityId}>
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>All institutions</SelectItem>
              {(report?.options.universities ?? []).map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-56">
          <Label className="text-xs">Escrow account</Label>
          <Select value={accountId} onValueChange={setAccountId}>
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>All accounts</SelectItem>
              {(report?.options.accounts ?? []).map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={exportExcel}>
          <Download className="mr-1 h-4 w-4" /> Download Excel
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            downloadCSV<StatementLine>("pay-statement", lines, [
              { header: "Date", value: (l) => new Date(l.date).toLocaleString() },
              { header: "Student", value: (l) => l.student },
              { header: "Funder", value: (l) => l.funder ?? "" },
              { header: "Institution", value: (l) => l.university ?? "" },
              { header: "Category", value: (l) => l.category },
              { header: "Gross", value: (l) => l.gross.toFixed(2) },
              { header: "Fee", value: (l) => l.fee.toFixed(2) },
              { header: "Net", value: (l) => l.net.toFixed(2) },
              { header: "Status", value: (l) => l.status },
              { header: "Settlement", value: (l) => l.settlementStatus },
              { header: "Reference", value: (l) => l.reference ?? "" },
            ])
          }
        >
          Export CSV
        </Button>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        {[
          { label: "Gross", value: money(report?.totals.gross ?? 0) },
          { label: "Fees", value: money(report?.totals.fee ?? 0) },
          { label: "Settled", value: money(report?.totals.settled ?? 0) },
          { label: "Variance vs escrow", value: money(report?.variance ?? 0) },
        ].map((c) => (
          <Card key={c.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">{c.label}</CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-semibold">{c.value}</CardContent>
          </Card>
        ))}
      </div>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="text-base">Escrow programme accounts</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead className="text-right">Deposits</TableHead>
                <TableHead className="text-right">Reserved</TableHead>
                <TableHead className="text-right">Settled</TableHead>
                <TableHead className="text-right">Fees</TableHead>
                <TableHead className="text-right">Available</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(report?.escrow ?? []).map((e) => (
                <TableRow key={e.accountId}>
                  <TableCell className="font-medium">{e.accountName}</TableCell>
                  <TableCell className="text-right">{money(e.deposits)}</TableCell>
                  <TableCell className="text-right">{money(e.reserved)}</TableCell>
                  <TableCell className="text-right">{money(e.settled)}</TableCell>
                  <TableCell className="text-right">{money(e.fees)}</TableCell>
                  <TableCell className="text-right font-medium">{money(e.available)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {q.isLoading ? (
            <div className="flex justify-center p-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : q.error ? (
            <div className="p-10 text-center text-sm text-destructive">
              {(q.error as Error).message}
            </div>
          ) : lines.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No payments match these filters.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>Date</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Funder / institution</TableHead>
                  <TableHead className="text-right">Gross</TableHead>
                  <TableHead className="text-right">Fee</TableHead>
                  <TableHead className="text-right">Net</TableHead>
                  <TableHead>Settlement</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <Fragment key={l.id}>
                    <TableRow
                      className="cursor-pointer"
                      onClick={() => setOpen((s) => ({ ...s, [l.id]: !s[l.id] }))}
                    >
                      <TableCell>
                        {open[l.id] ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </TableCell>
                      <TableCell>{new Date(l.date).toLocaleDateString()}</TableCell>
                      <TableCell>
                        <div className="font-medium">{l.student}</div>
                        <div className="text-xs capitalize text-muted-foreground">
                          {l.category} · {l.periodMonth ?? "—"}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {[l.funder, l.university].filter(Boolean).join(" · ") || "—"}
                      </TableCell>
                      <TableCell className="text-right">{money(l.gross)}</TableCell>
                      <TableCell className="text-right">
                        {money(l.fee)}
                        <div className="text-xs text-muted-foreground">
                          {l.feeRate.toFixed(2)}% · {l.feePayer}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-medium">{money(l.net)}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="capitalize">
                          {l.settlementStatus.replace(/_/g, " ")}
                        </Badge>
                      </TableCell>
                    </TableRow>
                    {open[l.id] && (
                      <TableRow>
                        <TableCell colSpan={8} className="bg-muted/40">
                          <div className="p-2 text-sm">
                            <div className="mb-2 font-medium">Audit history</div>
                            {l.history.length === 0 ? (
                              <div className="text-muted-foreground">
                                No steps recorded for this payment yet.
                              </div>
                            ) : (
                              <ul className="space-y-1">
                                {l.history.map((h, i) => (
                                  <li key={i} className="text-muted-foreground">
                                    <span className="font-medium capitalize text-foreground">
                                      {h.action}
                                    </span>{" "}
                                    · {new Date(h.at).toLocaleString()} {h.by ? `· ${h.by}` : ""}
                                    {h.detail ? ` — ${h.detail}` : ""}
                                  </li>
                                ))}
                              </ul>
                            )}
                            <div className="mt-2 text-xs text-muted-foreground">
                              Reference {l.reference ?? "—"} · Escrow account {l.account ?? "—"}
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
