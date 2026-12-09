import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { downloadCSV, downloadPDF, type ExportCol } from "@/lib/table-export";

export const Route = createFileRoute("/admin/provider-invoices")({
  head: () => ({
    meta: [
      { title: "Service provider invoices — Grow-Link Admin" },
      {
        name: "description",
        content: "Track and pay maintenance invoices raised for service providers.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const STATUSES = ["draft", "sent", "approved", "paid", "cancelled"] as const;

const money = (v: number | null | undefined) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type Row = {
  id: string;
  reference: string;
  issue_date: string;
  due_date: string;
  subtotal: number;
  vat_amount: number;
  total: number;
  amount_paid: number;
  status: string;
  notes: string | null;
  service_providers: { name: string; trade: string | null } | null;
  accommodations: { name: string } | null;
};

function Page() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const q = useQuery({
    queryKey: ["provider-invoices"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("provider_invoices")
        .select(
          "id, reference, issue_date, due_date, subtotal, vat_amount, total, amount_paid, status, notes, service_providers(name, trade), accommodations(name)",
        )
        .order("issue_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });

  const rows = (q.data ?? []).filter((r) => {
    if (statusFilter !== "all" && r.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const hay =
      `${r.reference} ${r.service_providers?.name ?? ""} ${r.accommodations?.name ?? ""} ${r.notes ?? ""}`.toLowerCase();
    return hay.includes(search.trim().toLowerCase());
  });

  const totalDue = rows.reduce((s, r) => s + Number(r.total) - Number(r.amount_paid), 0);

  const setStatus = async (id: string, status: string) => {
    const { error } = await supabase.from("provider_invoices").update({ status }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Invoice updated");
    void q.refetch();
  };

  const cols: ExportCol<Row>[] = [
    { header: "Reference", value: (r) => r.reference },
    { header: "Provider", value: (r) => r.service_providers?.name ?? "" },
    { header: "Residence", value: (r) => r.accommodations?.name ?? "" },
    { header: "Job", value: (r) => r.notes ?? "" },
    { header: "Issued", value: (r) => r.issue_date },
    { header: "Due", value: (r) => r.due_date },
    { header: "Subtotal", value: (r) => Number(r.subtotal).toFixed(2) },
    { header: "VAT", value: (r) => Number(r.vat_amount).toFixed(2) },
    { header: "Total", value: (r) => Number(r.total).toFixed(2) },
    { header: "Status", value: (r) => r.status },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service provider invoices"
        description="Payment invoices generated from completed maintenance jobs."
      />

      <div className="flex flex-wrap items-center gap-3">
        <Input
          className="max-w-xs"
          placeholder="Search reference, provider, residence"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="ml-auto flex items-center gap-2">
          <Badge variant="outline">Outstanding: {money(totalDue)}</Badge>
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadCSV("provider-invoices", rows, cols)}
          >
            <FileSpreadsheet className="mr-2 h-4 w-4" /> CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void downloadPDF("provider-invoices", "Service provider invoices", rows, cols, {
                kpis: [
                  { label: "Invoices", value: String(rows.length) },
                  { label: "Outstanding", value: money(totalDue) },
                ],
              })
            }
          >
            <Download className="mr-2 h-4 w-4" /> PDF
          </Button>
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Reference</TableHead>
              <TableHead>Provider</TableHead>
              <TableHead>Residence / job</TableHead>
              <TableHead>Issued</TableHead>
              <TableHead>Due</TableHead>
              <TableHead className="text-right">Subtotal</TableHead>
              <TableHead className="text-right">VAT</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {q.isLoading ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center text-sm text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center text-sm text-muted-foreground">
                  No provider invoices yet. Generate one from a completed maintenance job.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.reference}</TableCell>
                  <TableCell>
                    <div className="text-sm">{r.service_providers?.name ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">
                      {r.service_providers?.trade ?? ""}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="text-sm">{r.accommodations?.name ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">{r.notes ?? ""}</div>
                  </TableCell>
                  <TableCell className="text-xs">{r.issue_date}</TableCell>
                  <TableCell className="text-xs">{r.due_date}</TableCell>
                  <TableCell className="text-right">{money(r.subtotal)}</TableCell>
                  <TableCell className="text-right">{money(r.vat_amount)}</TableCell>
                  <TableCell className="text-right font-medium">{money(r.total)}</TableCell>
                  <TableCell>
                    <Select value={r.status} onValueChange={(v) => setStatus(r.id, v)}>
                      <SelectTrigger className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
