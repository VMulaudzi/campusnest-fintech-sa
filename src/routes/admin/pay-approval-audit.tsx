import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { downloadCSV } from "@/lib/table-export";
import { getPayApprovalAudit, type PayAuditRow } from "@/lib/pay-approval-audit.functions";

export const Route = createFileRoute("/admin/pay-approval-audit")({
  head: () => ({
    meta: [
      { title: "Payment approval history | Grow-Link Pay" },
      {
        name: "description",
        content:
          "Every payment approval, release and cancellation with who did it, what changed and the exact time.",
      },
      { property: "og:title", content: "Payment approval history | Grow-Link Pay" },
      {
        property: "og:description",
        content: "A full trail of student payment approvals and releases with actor and timestamp.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PayApprovalAuditPage,
});

const money = (v: number | null) =>
  v == null
    ? "—"
    : `R ${v.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const stamp = (iso: string) =>
  new Date(iso).toLocaleString("en-ZA", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

function PayApprovalAuditPage() {
  const load = useServerFn(getPayApprovalAudit);
  const [days, setDays] = useState("30");
  const [search, setSearch] = useState("");
  const [action, setAction] = useState("all");

  const audit = useQuery({
    queryKey: ["pay-approval-audit", days, action],
    queryFn: () => load({ data: { days: Number(days), action } }),
  });

  const term = search.trim().toLowerCase();
  const rows = (audit.data ?? []).filter((r) =>
    term
      ? `${r.studentName ?? ""} ${r.actorEmail ?? ""} ${r.action} ${r.reference ?? ""}`
          .toLowerCase()
          .includes(term)
      : true,
  );

  const actions = [...new Set((audit.data ?? []).map((r) => r.action))].sort();

  const exportCsv = () => {
    downloadCSV<PayAuditRow>("payment-approval-history", rows, [
      { header: "Exact time", value: (r) => r.at },
      {
        header: "Trail",
        value: (r) => (r.source === "payout" ? "Payment release" : "Student approval"),
      },
      { header: "Action", value: (r) => r.action },
      { header: "Student", value: (r) => r.studentName ?? "" },
      { header: "Category", value: (r) => r.category ?? "" },
      { header: "Amount", value: (r) => r.amount ?? "" },
      { header: "Who", value: (r) => r.actorEmail ?? r.actorId ?? "" },
      { header: "Role", value: (r) => r.actorRole ?? "" },
      { header: "Status before", value: (r) => r.statusBefore ?? "" },
      { header: "Status after", value: (r) => r.statusAfter ?? "" },
      { header: "What changed", value: (r) => r.changed },
      { header: "Reference", value: (r) => r.reference ?? "" },
    ]);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment approval history"
        description="Every approval, release, cancellation and failure on student payments — who did it, what changed and the exact time."
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="audit-days">Period</Label>
          <Select value={days} onValueChange={setDays}>
            <SelectTrigger id="audit-days" className="w-[170px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="90">Last 90 days</SelectItem>
              <SelectItem value="365">Last 12 months</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-action">Action</Label>
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger id="audit-action" className="w-[230px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Every action</SelectItem>
              {actions.map((a) => (
                <SelectItem key={a} value={a}>
                  {a.replace(/_/g, " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-search">Search</Label>
          <Input
            id="audit-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Student, person or reference"
            className="w-[260px]"
          />
        </div>
        <Button variant="outline" onClick={() => void audit.refetch()} disabled={audit.isFetching}>
          {audit.isFetching ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-2 h-4 w-4" />
          )}
          Refresh
        </Button>
        <Button variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
          <Download className="mr-2 h-4 w-4" /> Download CSV
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {rows.length} recorded action{rows.length === 1 ? "" : "s"}
          </CardTitle>
          <CardDescription>Newest first. Times are shown to the second.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {audit.isLoading ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading the history…
            </div>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing recorded for this period.</p>
          ) : (
            <table className="w-full min-w-[900px] text-sm">
              <caption className="sr-only">Payment approval and release history</caption>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="py-2 pr-4">
                    Exact time
                  </th>
                  <th scope="col" className="py-2 pr-4">
                    Action
                  </th>
                  <th scope="col" className="py-2 pr-4">
                    Student
                  </th>
                  <th scope="col" className="py-2 pr-4">
                    Amount
                  </th>
                  <th scope="col" className="py-2 pr-4">
                    Who
                  </th>
                  <th scope="col" className="py-2 pr-4">
                    Changed
                  </th>
                  <th scope="col" className="py-2">
                    Reference
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b align-top last:border-0">
                    <td className="py-2 pr-4 whitespace-nowrap">{stamp(r.at)}</td>
                    <td className="py-2 pr-4">
                      <Badge variant={r.source === "payout" ? "default" : "secondary"}>
                        {r.action.replace(/_/g, " ")}
                      </Badge>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {r.source === "payout" ? "Payment release" : "Student approval"}
                        {r.category ? ` · ${r.category.replace(/_/g, " ")}` : ""}
                      </span>
                    </td>
                    <td className="py-2 pr-4">{r.studentName ?? "—"}</td>
                    <td className="py-2 pr-4">{money(r.amount)}</td>
                    <td className="py-2 pr-4">
                      {r.actorEmail ?? r.actorId ?? "System"}
                      {r.actorRole ? (
                        <span className="block text-xs text-muted-foreground">{r.actorRole}</span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-4 text-xs text-muted-foreground">
                      {r.statusBefore || r.statusAfter ? (
                        <span className="block text-foreground">
                          {(r.statusBefore ?? "—").replace(/_/g, " ")} →{" "}
                          {(r.statusAfter ?? "—").replace(/_/g, " ")}
                        </span>
                      ) : null}
                      {r.changed || "—"}
                    </td>
                    <td className="py-2 text-xs">{r.reference ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
