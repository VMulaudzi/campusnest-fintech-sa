import { DocumentOrPhotoPicker } from "@/components/document-or-photo-picker";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { TablesUpdate } from "@/integrations/supabase/types";

import { PageHeader } from "@/components/page-header";
import { SignaturePad } from "@/components/signature-pad";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Download, FileUp, Loader2, Plus, ReceiptText } from "lucide-react";
import { downloadCSV, type ExportCol } from "@/lib/table-export";
import { RequireModule } from "@/components/require-module";
import { useCan } from "@/lib/rbac";

export const Route = createFileRoute("/admin/payment-requests")({
  head: () => ({
    meta: [
      { title: "Payment requests — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Raise maintenance and operations payment requests, attach service provider invoices, and capture requester and approver signatures.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="payment_requests">
      <Page />
    </RequireModule>
  ),
});

const STATUSES = ["draft", "submitted", "approved", "rejected", "paid", "cancelled"] as const;
const CATEGORIES = ["maintenance", "operations"] as const;

const money = (v: number | null | undefined) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmt = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—";

type Row = {
  id: string;
  reference: string;
  category: string;
  title: string;
  description: string | null;
  accommodation_id: string | null;
  service_provider_id: string | null;
  amount: number;
  vat_amount: number;
  total: number | null;
  payment_due_date: string | null;
  status: string;
  requester_name: string | null;
  requester_role: string | null;
  requester_signature: string | null;
  requested_at: string | null;
  approver_name: string | null;
  approver_signature: string | null;
  approved_at: string | null;
  decision_notes: string | null;
  paid_at: string | null;
  platform_fee_percent: number | null;
  platform_fee_amount: number | null;
  provider_net_amount: number | null;
  created_at: string;
  accommodations: { name: string } | null;
  service_providers: { name: string } | null;
};

const statusTone: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  submitted: "bg-warning/15 text-warning-ink",
  approved: "bg-success/15 text-success-ink",
  paid: "bg-success text-success-foreground",
  rejected: "bg-destructive/15 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
};

function Page() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ["payment-requests"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payment_requests")
        .select(
          "id, reference, category, title, description, accommodation_id, service_provider_id, amount, vat_amount, total, payment_due_date, status, requester_name, requester_role, requester_signature, requested_at, approver_name, approver_signature, approved_at, decision_notes, paid_at, platform_fee_percent, platform_fee_amount, provider_net_amount, created_at, accommodations(name), service_providers(name)",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (list.data ?? []).filter((r) => {
      if (status !== "all" && r.status !== status) return false;
      if (category !== "all" && r.category !== category) return false;
      if (!term) return true;
      return [
        r.reference,
        r.title,
        r.accommodations?.name,
        r.service_providers?.name,
        r.requester_name,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  }, [list.data, search, status, category]);

  const totals = useMemo(() => {
    const sum = (f: (r: Row) => boolean) =>
      rows.filter(f).reduce((acc, r) => acc + Number(r.total ?? 0), 0);
    return {
      awaiting: sum((r) => r.status === "submitted"),
      approved: sum((r) => r.status === "approved"),
      paid: sum((r) => r.status === "paid"),
      platformFee: rows
        .filter((r) => r.status === "approved" || r.status === "paid")
        .reduce((acc, r) => acc + Number(r.platform_fee_amount ?? 0), 0),
    };
  }, [rows]);

  const open = (list.data ?? []).find((r) => r.id === openId) ?? null;

  const exportCsv = () => {
    const cols: ExportCol<Row>[] = [
      { header: "Reference", value: (r) => r.reference },
      { header: "Category", value: (r) => r.category },
      { header: "Title", value: (r) => r.title },
      { header: "Residence", value: (r) => r.accommodations?.name ?? "" },
      { header: "Service provider", value: (r) => r.service_providers?.name ?? "" },
      { header: "Amount", value: (r) => Number(r.amount ?? 0).toFixed(2) },
      { header: "VAT", value: (r) => Number(r.vat_amount ?? 0).toFixed(2) },
      { header: "Total", value: (r) => Number(r.total ?? 0).toFixed(2) },
      {
        header: "Grow-Link fee %",
        value: (r) =>
          r.platform_fee_percent != null
            ? `${(Number(r.platform_fee_percent) * 100).toFixed(1)}%`
            : "",
      },
      {
        header: "Grow-Link fee",
        value: (r) =>
          r.platform_fee_amount != null ? Number(r.platform_fee_amount).toFixed(2) : "",
      },
      {
        header: "Net to provider",
        value: (r) =>
          r.provider_net_amount != null ? Number(r.provider_net_amount).toFixed(2) : "",
      },
      { header: "Status", value: (r) => r.status },
      { header: "Requested", value: (r) => r.requested_at ?? "" },
      { header: "Approved", value: (r) => r.approved_at ?? "" },
    ];
    void downloadCSV("payment-requests", rows, cols);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment requests"
        description="Raise maintenance and operations payments, attach service provider invoices and capture both signatures before funds are released."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportCsv} disabled={!rows.length}>
              <Download className="mr-2 h-4 w-4" aria-hidden /> Export CSV
            </Button>
            <Button onClick={() => setCreating(true)}>
              <Plus className="mr-2 h-4 w-4" aria-hidden /> New request
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <SummaryCard label="Awaiting approval" value={money(totals.awaiting)} />
        <SummaryCard label="Approved, unpaid" value={money(totals.approved)} />
        <SummaryCard label="Paid" value={money(totals.paid)} />
        <SummaryCard label="Grow-Link fee earned" value={money(totals.platformFee)} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">All requests</CardTitle>
          <CardDescription>Filter by status, category, residence or reference.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              placeholder="Search reference, title, residence…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search payment requests"
            />
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger aria-label="Filter by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s} className="capitalize">
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger aria-label="Filter by category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c} className="capitalize">
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {list.isLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No payment requests match these filters.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Reference</TableHead>
                    <TableHead>Title</TableHead>
                    <TableHead>Residence</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Open</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-mono text-xs">{r.reference}</TableCell>
                      <TableCell className="max-w-[16rem] truncate">{r.title}</TableCell>
                      <TableCell>{r.accommodations?.name ?? "—"}</TableCell>
                      <TableCell className="capitalize">{r.category}</TableCell>
                      <TableCell className="text-right">{money(r.total)}</TableCell>
                      <TableCell>
                        <Badge className={statusTone[r.status] ?? ""} variant="secondary">
                          {r.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="outline" onClick={() => setOpenId(r.id)}>
                          View
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <CreateDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={() => qc.invalidateQueries({ queryKey: ["payment-requests"] })}
      />
      <DetailDialog
        row={open}
        onClose={() => setOpenId(null)}
        onChanged={() => qc.invalidateQueries({ queryKey: ["payment-requests"] })}
      />
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="pt-6">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-semibold text-primary">{value}</p>
      </CardContent>
    </Card>
  );
}

function useOptions() {
  const accommodations = useQuery({
    queryKey: ["pr-accommodations"],
    queryFn: async () => {
      const { data } = await supabase.from("accommodations").select("id, name").order("name");
      return data ?? [];
    },
  });
  const providers = useQuery({
    queryKey: ["pr-service-providers"],
    queryFn: async () => {
      const { data } = await supabase.from("service_providers").select("id, name").order("name");
      return data ?? [];
    },
  });
  return { accommodations: accommodations.data ?? [], providers: providers.data ?? [] };
}

function CreateDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: () => void;
}) {
  const { accommodations, providers } = useOptions();
  const [form, setForm] = useState({
    category: "maintenance",
    title: "",
    description: "",
    accommodation_id: "",
    service_provider_id: "",
    amount: "",
    vat_amount: "",
    payment_due_date: "",
    requester_name: "",
    requester_role: "",
  });
  const [signature, setSignature] = useState<string | null>(null);
  const [submitAfterSave, setSubmitAfterSave] = useState(true);

  const create = useMutation({
    mutationFn: async () => {
      if (!form.title.trim()) throw new Error("Give the request a title.");
      const amount = Number(form.amount || 0);
      if (!(amount > 0)) throw new Error("Enter an amount greater than zero.");
      if (submitAfterSave && !signature)
        throw new Error("Sign as the requester before submitting.");
      const { data: u } = await supabase.auth.getUser();
      const { error } = await supabase.from("payment_requests").insert({
        category: form.category,
        title: form.title.trim(),
        description: form.description.trim() || null,
        accommodation_id: form.accommodation_id || null,
        service_provider_id: form.service_provider_id || null,
        amount,
        vat_amount: Number(form.vat_amount || 0),
        payment_due_date: form.payment_due_date || null,
        status: submitAfterSave ? "submitted" : "draft",
        requester_user_id: u.user?.id ?? null,
        requester_name: form.requester_name.trim() || null,
        requester_role: form.requester_role.trim() || null,
        requester_signature: signature,
        requested_at: submitAfterSave ? new Date().toISOString() : null,
        created_by: u.user?.id ?? undefined,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Payment request created.");
      onCreated();
      onOpenChange(false);
      setForm({
        category: "maintenance",
        title: "",
        description: "",
        accommodation_id: "",
        service_provider_id: "",
        amount: "",
        vat_amount: "",
        payment_due_date: "",
        requester_name: "",
        requester_role: "",
      });
      setSignature(null);
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not create the request."),
  });

  const total = Number(form.amount || 0) + Number(form.vat_amount || 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New payment request</DialogTitle>
          <DialogDescription>
            Capture the spend, attach it to a residence and sign as the requester.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Category</Label>
              <Select
                value={form.category}
                onValueChange={(v) => setForm({ ...form, category: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c} className="capitalize">
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="pr-due">Payment due date</Label>
              <Input
                id="pr-due"
                type="date"
                value={form.payment_due_date}
                onChange={(e) => setForm({ ...form, payment_due_date: e.target.value })}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="pr-title">Title</Label>
            <Input
              id="pr-title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Geyser replacement — Block B"
            />
          </div>

          <div>
            <Label htmlFor="pr-desc">Description / motivation</Label>
            <Textarea
              id="pr-desc"
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Residence</Label>
              <Select
                value={form.accommodation_id || "none"}
                onValueChange={(v) => setForm({ ...form, accommodation_id: v === "none" ? "" : v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select residence" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not residence specific</SelectItem>
                  {accommodations.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Service provider</Label>
              <Select
                value={form.service_provider_id || "none"}
                onValueChange={(v) =>
                  setForm({ ...form, service_provider_id: v === "none" ? "" : v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select provider" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {providers.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="pr-amount">Amount (excl. VAT)</Label>
              <Input
                id="pr-amount"
                type="number"
                min="0"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="pr-vat">VAT</Label>
              <Input
                id="pr-vat"
                type="number"
                min="0"
                step="0.01"
                value={form.vat_amount}
                onChange={(e) => setForm({ ...form, vat_amount: e.target.value })}
              />
            </div>
            <div>
              <Label>Total</Label>
              <p className="mt-2 text-lg font-semibold text-primary">{money(total)}</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="pr-req-name">Requester name</Label>
              <Input
                id="pr-req-name"
                value={form.requester_name}
                onChange={(e) => setForm({ ...form, requester_name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="pr-req-role">Requester role</Label>
              <Input
                id="pr-req-role"
                value={form.requester_role}
                placeholder="Building manager"
                onChange={(e) => setForm({ ...form, requester_role: e.target.value })}
              />
            </div>
          </div>

          <SignaturePad
            label="Requester signature"
            value={signature}
            onChange={setSignature}
            hint="Draw your signature. Required when submitting for approval."
          />

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={submitAfterSave}
              onChange={(e) => setSubmitAfterSave(e.target.checked)}
            />
            Submit for approval immediately
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => create.mutate()} disabled={create.isPending}>
            {create.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            ) : null}
            Save request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DetailDialog({
  row,
  onClose,
  onChanged,
}: {
  row: Row | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { has } = useCan();
  const canApprove = has("payment_approver") || has("super_admin");
  const [approverName, setApproverName] = useState("");
  const [approverSignature, setApproverSignature] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [uploading, setUploading] = useState(false);

  const docs = useQuery({
    queryKey: ["payment-request-docs", row?.id],
    enabled: !!row?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payment_request_documents")
        .select("id, kind, file_name, file_path, mime_type, size_bytes, created_at")
        .eq("payment_request_id", row!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const setStatus = useMutation({
    mutationFn: async (patch: TablesUpdate<"payment_requests">) => {
      const { error } = await supabase.from("payment_requests").update(patch).eq("id", row!.id);

      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Payment request updated.");
      onChanged();
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Could not update the request."),
  });

  const upload = async (file: File) => {
    if (!row) return;
    if (file.size > 10 * 1024 * 1024) return toast.error("File must be under 10 MB.");
    setUploading(true);
    try {
      const safe = file.name.replace(/[^\w.-]+/g, "_").slice(-80);
      const path = `${row.id}/${Date.now()}-${safe}`;
      const { error: upErr } = await supabase.storage
        .from("payment-request-documents")
        .upload(path, file, { contentType: file.type || "application/octet-stream" });
      if (upErr) throw upErr;
      const { data: u } = await supabase.auth.getUser();
      const { error } = await supabase.from("payment_request_documents").insert({
        payment_request_id: row.id,
        kind: "invoice",
        file_name: file.name.slice(0, 200),
        file_path: path,
        mime_type: file.type || null,
        size_bytes: file.size,
        uploaded_by: u.user?.id ?? undefined,
      });
      if (error) throw error;
      toast.success("Invoice attached.");
      void docs.refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const openDoc = async (path: string) => {
    const { data, error } = await supabase.storage
      .from("payment-request-documents")
      .createSignedUrl(path, 300);
    if (error || !data?.signedUrl) return toast.error(error?.message ?? "Could not open the file.");
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  if (!row) return null;

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm">{row.reference}</span>
            <Badge className={statusTone[row.status] ?? ""} variant="secondary">
              {row.status}
            </Badge>
          </DialogTitle>
          <DialogDescription>{row.title}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Detail label="Category" value={row.category} />
            <Detail label="Residence" value={row.accommodations?.name ?? "—"} />
            <Detail label="Service provider" value={row.service_providers?.name ?? "—"} />
            <Detail label="Payment due" value={row.payment_due_date ?? "—"} />
            <Detail label="Amount (excl. VAT)" value={money(row.amount)} />
            <Detail label="VAT" value={money(row.vat_amount)} />
            <Detail label="Total" value={money(row.total)} />
            <Detail label="Created" value={fmt(row.created_at)} />
          </div>

          {row.platform_fee_amount != null ? (
            <div className="rounded-lg border bg-muted/40 p-3">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Grow-Link facility fee
              </p>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                <Detail
                  label={`Fee (${((Number(row.platform_fee_percent) || 0) * 100).toFixed(1)}%)`}
                  value={money(row.platform_fee_amount)}
                />
                <Detail label="Net to provider" value={money(row.provider_net_amount)} />
                <Detail label="Invoice total" value={money(row.total)} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Charged to the service provider only once the job is completed, verified and
                approved for payment.
              </p>
            </div>
          ) : null}

          {row.description ? (
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Motivation</p>
              <p className="mt-1 whitespace-pre-wrap text-sm">{row.description}</p>
            </div>
          ) : null}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Service provider invoices &amp; quotes</CardTitle>
              <CardDescription>Attach the supporting invoice before approval.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2">
                <DocumentOrPhotoPicker
                  disabled={uploading}
                  context="Payment request invoice"
                  documentLabel="Upload PDF invoice"
                  accept="application/pdf,.pdf"
                  onPick={(f) => {
                    if (f) void upload(f);
                  }}
                />
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <FileUp className="h-4 w-4 text-muted-foreground" aria-hidden />
                )}
              </div>
              {(docs.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No documents attached yet.</p>
              ) : (
                <ul className="space-y-2">
                  {(docs.data ?? []).map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center justify-between gap-3 rounded-md border p-2"
                    >
                      <span className="flex min-w-0 items-center gap-2 text-sm">
                        <ReceiptText
                          className="h-4 w-4 shrink-0 text-muted-foreground"
                          aria-hidden
                        />
                        <span className="truncate">{d.file_name}</span>
                      </span>
                      <Button size="sm" variant="outline" onClick={() => void openDoc(d.file_path)}>
                        Open
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Requester</p>
              <p className="text-sm font-medium">{row.requester_name ?? "—"}</p>
              <p className="text-xs text-muted-foreground">
                {row.requester_role ?? "—"} · {fmt(row.requested_at)}
              </p>
              {row.requester_signature ? (
                <img
                  src={row.requester_signature}
                  alt="Requester signature"
                  className="h-20 w-full object-contain"
                />
              ) : (
                <p className="text-xs text-muted-foreground">Not signed.</p>
              )}
            </div>
            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Approver</p>
              {row.approver_signature ? (
                <>
                  <p className="text-sm font-medium">{row.approver_name ?? "—"}</p>
                  <p className="text-xs text-muted-foreground">{fmt(row.approved_at)}</p>
                  <img
                    src={row.approver_signature}
                    alt="Approver signature"
                    className="h-20 w-full object-contain"
                  />
                </>
              ) : (
                <>
                  <Label htmlFor="pr-approver">Approver name</Label>
                  <Input
                    id="pr-approver"
                    value={approverName}
                    onChange={(e) => setApproverName(e.target.value)}
                  />
                  <SignaturePad
                    label="Approver signature"
                    value={approverSignature}
                    onChange={setApproverSignature}
                  />
                </>
              )}
            </div>
          </div>

          <div>
            <Label htmlFor="pr-notes">Decision notes</Label>
            <Textarea
              id="pr-notes"
              rows={2}
              value={notes || row.decision_notes || ""}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="flex-wrap gap-2">
          {row.status === "draft" ? (
            <Button
              onClick={() =>
                setStatus.mutate({ status: "submitted", requested_at: new Date().toISOString() })
              }
              disabled={setStatus.isPending}
            >
              Submit for approval
            </Button>
          ) : null}
          {row.status === "submitted" && canApprove ? (
            <>
              <Button
                variant="outline"
                onClick={() =>
                  setStatus.mutate({
                    status: "rejected",
                    decision_notes: notes || row.decision_notes || null,
                  })
                }
                disabled={setStatus.isPending}
              >
                Reject
              </Button>
              <Button
                onClick={async () => {
                  if (!approverSignature) return toast.error("Sign as the approver first.");
                  const { data: u } = await supabase.auth.getUser();
                  setStatus.mutate({
                    status: "approved",
                    approver_user_id: u.user?.id ?? null,
                    approver_name: approverName.trim() || null,
                    approver_signature: approverSignature,
                    approved_at: new Date().toISOString(),
                    decision_notes: notes || row.decision_notes || null,
                  });
                }}
                disabled={setStatus.isPending}
              >
                Approve
              </Button>
            </>
          ) : null}
          {row.status === "submitted" && !canApprove ? (
            <p className="mr-auto text-xs text-muted-foreground">
              Only a designated payment approver can approve or decline this request.
            </p>
          ) : null}
          {row.status === "approved" ? (
            <Button
              onClick={() =>
                setStatus.mutate({ status: "paid", paid_at: new Date().toISOString() })
              }
              disabled={setStatus.isPending}
            >
              Mark paid
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm capitalize">{value}</p>
    </div>
  );
}
