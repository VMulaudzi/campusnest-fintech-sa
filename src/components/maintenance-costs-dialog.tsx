import { useState, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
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
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2, Plus, ReceiptText, Download } from "lucide-react";
import { downloadPDF, type ExportCol } from "@/lib/table-export";

const KINDS = ["labour", "parts", "callout", "travel", "other"] as const;

const money = (v: number | null | undefined) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type CostItem = {
  id: string;
  kind: string;
  description: string;
  quantity: number;
  unit_amount: number;
  line_total: number | null;
  vat_applicable: boolean;
};

type InvoiceLine = {
  description: string;
  quantity: number;
  unit_amount: number;
  line_total: number;
};

type Invoice = {
  id: string;
  reference: string;
  issue_date: string;
  due_date: string;
  subtotal: number;
  vat_amount: number;
  total: number;
  status: string;
  provider_invoice_lines: InvoiceLine[] | null;
};

export function MaintenanceCostsDialog({
  requestId,
  requestTitle,
  status,
  providerName,
  providerId,
  trigger,
}: {
  requestId: string;
  requestTitle: string;
  status: string;
  providerName?: string | null;
  providerId?: string | null;
  trigger: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<string>("labour");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitAmount, setUnitAmount] = useState("");
  const [vatApplicable, setVatApplicable] = useState(false);
  const [vatRate, setVatRate] = useState("15");
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();

  const items = useQuery({
    queryKey: ["maintenance-cost-items", requestId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("maintenance_cost_items")
        .select("id, kind, description, quantity, unit_amount, line_total, vat_applicable")
        .eq("request_id", requestId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as CostItem[];
    },
  });

  const invoice = useQuery({
    queryKey: ["provider-invoice-for-request", requestId],
    enabled: open,
    queryFn: async () => {
      const { data: lines, error: lineErr } = await supabase
        .from("provider_invoice_lines")
        .select("invoice_id")
        .eq("request_id", requestId)
        .limit(1);
      if (lineErr) throw lineErr;
      const invoiceId = lines?.[0]?.invoice_id;
      if (!invoiceId) return null;
      const { data, error } = await supabase
        .from("provider_invoices")
        .select(
          "id, reference, issue_date, due_date, subtotal, vat_amount, total, status, provider_invoice_lines(description, quantity, unit_amount, line_total)",
        )
        .eq("id", invoiceId)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as Invoice | null;
    },
  });

  const rows = items.data ?? [];
  const subtotal = rows.reduce((s, r) => s + Number(r.line_total ?? 0), 0);
  const vatable = rows.reduce((s, r) => s + (r.vat_applicable ? Number(r.line_total ?? 0) : 0), 0);
  const vat = (vatable * Number(vatRate || 0)) / 100;
  const closed = status === "completed" || status === "paid";

  const addItem = async () => {
    const qty = Number(quantity);
    const amount = Number(unitAmount);
    if (!description.trim()) return toast.error("Add a description for the cost line");
    if (!Number.isFinite(qty) || qty <= 0) return toast.error("Quantity must be greater than zero");
    if (!Number.isFinite(amount) || amount < 0) return toast.error("Enter a valid unit amount");
    setBusy(true);
    const { error } = await supabase.from("maintenance_cost_items").insert({
      request_id: requestId,
      kind,
      description: description.trim(),
      quantity: qty,
      unit_amount: amount,
      vat_applicable: vatApplicable,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    setDescription("");
    setQuantity("1");
    setUnitAmount("");
    toast.success("Cost line added");
    void items.refetch();
  };

  const removeItem = async (id: string) => {
    const { error } = await supabase.from("maintenance_cost_items").delete().eq("id", id);
    if (error) return toast.error(error.message);
    void items.refetch();
  };

  const generateInvoice = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("generate_provider_invoice", {
      _request_id: requestId,
      _vat_rate: Number(vatRate || 0),
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Provider invoice generated");
    void invoice.refetch();
    void qc.invalidateQueries({ queryKey: ["provider-invoices"] });
    void qc.invalidateQueries({ queryKey: ["crud", "maintenance_requests"] });
  };

  const downloadInvoice = async () => {
    const inv = invoice.data;
    if (!inv) return;
    const cols: ExportCol<InvoiceLine>[] = [
      { header: "Description", value: (l) => l.description },
      { header: "Qty", value: (l) => Number(l.quantity).toFixed(2) },
      { header: "Unit (ZAR)", value: (l) => Number(l.unit_amount).toFixed(2) },
      { header: "Line total (ZAR)", value: (l) => Number(l.line_total).toFixed(2) },
    ];
    await downloadPDF(
      `provider-invoice-${inv.reference}`,
      `Service provider invoice ${inv.reference}`,
      inv.provider_invoice_lines ?? [],
      cols,
      {
        subtitle: `${providerName ?? "Service provider"} · ${requestTitle} · Issued ${inv.issue_date} · Due ${inv.due_date}`,
        kpis: [
          { label: "Subtotal", value: money(inv.subtotal) },
          { label: "VAT", value: money(inv.vat_amount) },
          { label: "Total due", value: money(inv.total) },
        ],
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Job costs & provider invoice</DialogTitle>
          <DialogDescription>
            {requestTitle} · {providerName ?? "No provider assigned"}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <div className="rounded-lg border p-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-5">
              <div className="sm:col-span-1">
                <Label>Type</Label>
                <Select value={kind} onValueChange={setKind}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {KINDS.map((k) => (
                      <SelectItem key={k} value={k}>
                        {k}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Label>Description</Label>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Geyser element replacement"
                  maxLength={200}
                />
              </div>
              <div>
                <Label>Qty / hours</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </div>
              <div>
                <Label>Unit (ZAR)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={unitAmount}
                  onChange={(e) => setUnitAmount(e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={vatApplicable}
                  onCheckedChange={(v) => setVatApplicable(v === true)}
                />
                VAT applies to this line
              </label>
              <Button onClick={addItem} disabled={busy} size="sm">
                <Plus className="mr-2 h-4 w-4" /> Add cost line
              </Button>
            </div>
          </div>

          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Type</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Unit</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-sm text-muted-foreground">
                      No costs recorded yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <Badge variant="outline">{r.kind}</Badge>
                      </TableCell>
                      <TableCell>
                        {r.description}
                        {r.vat_applicable ? (
                          <span className="ml-2 text-xs text-muted-foreground">VAT</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right">{Number(r.quantity).toFixed(2)}</TableCell>
                      <TableCell className="text-right">{money(r.unit_amount)}</TableCell>
                      <TableCell className="text-right font-medium">
                        {money(r.line_total)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => removeItem(r.id)}
                          title="Remove line"
                          disabled={!!invoice.data}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <div className="grid gap-3 sm:grid-cols-4 text-sm">
            <div>
              <Label>VAT rate (%)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={vatRate}
                onChange={(e) => setVatRate(e.target.value)}
                disabled={!!invoice.data}
              />
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">Subtotal</div>
              <div className="font-semibold">{money(subtotal)}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">VAT</div>
              <div className="font-semibold">{money(vat)}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">Total</div>
              <div className="font-semibold">{money(subtotal + vat)}</div>
            </div>
          </div>

          {invoice.data ? (
            <div className="rounded-lg border p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium">Invoice {invoice.data.reference}</div>
                  <div className="text-xs text-muted-foreground">
                    Issued {invoice.data.issue_date} · Due {invoice.data.due_date} ·{" "}
                    {money(invoice.data.total)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{invoice.data.status}</Badge>
                  <Button size="sm" variant="outline" onClick={downloadInvoice}>
                    <Download className="mr-2 h-4 w-4" /> Download PDF
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {closed
                  ? providerId
                    ? "Generate the payment invoice for the assigned service provider."
                    : "Assign a service provider before invoicing."
                  : "The job must be completed before an invoice can be generated."}
              </p>
              <Button
                onClick={generateInvoice}
                disabled={busy || !closed || !providerId || rows.length === 0}
              >
                <ReceiptText className="mr-2 h-4 w-4" /> Generate provider invoice
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
