import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileWarning,
  Inbox,
  Plus,
  Send,
  Upload,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  errorReportCsv,
  parseUploadCsv,
  templateCsv,
  type BatchRowInput,
} from "@/lib/pay-batch-validation";
import {
  addPayBatchRow,
  checkPayBatchLoad,
  decidePayBatch,
  getPayBatch,
  listPayBatches,
  loadPayBatchFunding,
  openPayBatch,
  removePayBatchRow,
  submitPayBatch,
  uploadPayBatchRows,
} from "@/lib/pay-batches.functions";

export const Route = createFileRoute("/admin/pay-batches")({
  head: () => ({
    meta: [
      { title: "Monthly funding batches — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Prepare, validate and approve each university's monthly student funding before it reaches student accounts.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const money = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  changes_uploaded: "Changes uploaded",
  validated: "Validated",
  awaiting_university_approval: "Awaiting approval",
  university_approved: "Approved",
  funding_loaded: "Funding loaded",
  awaiting_student_release: "Awaiting student release",
  payment_processing: "Payment processing",
  paid: "Paid",
  reconciled: "Reconciled",
  rejected: "Rejected",
  partially_approved: "Partially approved",
  suspended: "Suspended",
  failed: "Failed",
  reversed: "Reversed",
  expired: "Expired",
  under_review: "Under review",
};

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "university_approved" || status === "paid" || status === "reconciled"
      ? "bg-success-soft text-success-ink"
      : status === "rejected" || status === "failed"
        ? "bg-destructive-soft text-destructive-soft-foreground"
        : status === "awaiting_university_approval"
          ? "bg-warning-soft text-warning"
          : "bg-primary/10 text-primary";
  return <Badge className={cls}>{STATUS_LABELS[status] ?? status}</Badge>;
}

function downloadText(name: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function thisMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function Page() {
  const [openId, setOpenId] = useState<string | null>(null);
  return openId ? (
    <BatchDetail batchId={openId} onBack={() => setOpenId(null)} />
  ) : (
    <BatchList onOpen={setOpenId} />
  );
}

/* --------------------------------- List ---------------------------------- */

function BatchList({ onOpen }: { onOpen: (id: string) => void }) {
  const qc = useQueryClient();
  const list = useServerFn(listPayBatches);
  const open = useServerFn(openPayBatch);
  const [creating, setCreating] = useState(false);
  const [universityId, setUniversityId] = useState("");
  const [funderId, setFunderId] = useState("");
  const [period, setPeriod] = useState(thisMonth());

  const { data: batches = [], isLoading } = useQuery({
    queryKey: ["pay-batches"],
    queryFn: () => list({ data: {} }),
  });

  const { data: universities = [] } = useQuery({
    queryKey: ["pay-batch-universities"],
    queryFn: async () => {
      const { data, error } = await supabase.from("universities").select("id, name").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: funders = [] } = useQuery({
    queryKey: ["pay-batch-funders"],
    queryFn: async () => {
      const { data, error } = await supabase.from("funders").select("id, name").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const create = useMutation({
    mutationFn: () =>
      open({
        data: {
          universityId,
          periodMonth: `${period}-01`,
          funderId: funderId || null,
        },
      }),
    onSuccess: (r) => {
      toast.success(
        r.created
          ? r.carriedForward
            ? `Batch opened with ${r.carriedForward} recurring student(s) carried forward.`
            : "Batch opened. Upload the funding register to get started."
          : "That month is already open for this institution.",
      );
      setCreating(false);
      qc.invalidateQueries({ queryKey: ["pay-batches"] });
      onOpen(r.id);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const awaiting = batches.filter((b) => b.status === "awaiting_university_approval").length;

  return (
    <div>
      <PageHeader
        title="Monthly funding batches"
        description="Each institution's student funding for one month — prepared, checked, approved, then loaded into student accounts."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="mr-1 h-4 w-4" /> Open a month
          </Button>
        }
      />

      {awaiting > 0 && (
        <Card className="mb-4 border-warning/40 bg-warning-soft/40">
          <CardContent className="flex items-center gap-2 py-3 text-sm">
            <FileWarning className="h-4 w-4 text-warning" />
            {awaiting} batch{awaiting === 1 ? "" : "es"} awaiting a university approver's decision.
          </CardContent>
        </Card>
      )}

      {isLoading ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Loading…
          </CardContent>
        </Card>
      ) : batches.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-sm text-muted-foreground">
            <Inbox className="h-8 w-8 opacity-40" />
            No funding months opened yet.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {batches.map((b) => (
            <Card
              key={b.id}
              className="cursor-pointer transition hover:border-primary/40"
              onClick={() => onOpen(b.id)}
            >
              <CardContent className="grid gap-4 p-5 md:grid-cols-[1fr_auto] md:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{b.universityName}</span>
                    <span className="text-xs text-muted-foreground">{b.reference}</span>
                    <StatusBadge status={b.status} />
                    {b.isInitialRegister && <Badge variant="outline">Initial register</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {b.periodLabel}
                    {b.funderName ? ` · Funder: ${b.funderName}` : ""} · {b.lineCount} funded
                    student
                    {b.lineCount === 1 ? "" : "s"}
                    {b.invalidCount ? ` · ${b.invalidCount} with errors` : ""}
                  </p>
                </div>
                <p className="font-serif text-2xl font-semibold text-primary">
                  {money(b.totalAmount)}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Open a funding month</DialogTitle>
            <DialogDescription>
              Recurring students approved last month are carried forward automatically, so only
              changes need uploading.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Institution</Label>
              <Select value={universityId} onValueChange={setUniversityId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose an institution" />
                </SelectTrigger>
                <SelectContent>
                  {universities.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Funder (optional)</Label>
              <Select value={funderId} onValueChange={setFunderId}>
                <SelectTrigger>
                  <SelectValue placeholder="All funders" />
                </SelectTrigger>
                <SelectContent>
                  {funders.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Funding month</Label>
              <Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => create.mutate()}
              disabled={!universityId || !period || create.isPending}
            >
              Open month
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* -------------------------------- Detail ---------------------------------- */

const BLANK_ROW: BatchRowInput = {
  recordAction: "add",
  studentNumber: "",
  idNumber: "",
  fullName: "",
  mobileNumber: "",
  email: "",
  funderCode: "",
  category: "accommodation",
  amount: "",
  startDate: "",
  beneficiaryName: "",
  academicTerm: "",
  sponsorReference: "",
  paymentPurpose: "",
};

function BatchDetail({ batchId, onBack }: { batchId: string; onBack: () => void }) {
  const qc = useQueryClient();
  const get = useServerFn(getPayBatch);
  const upload = useServerFn(uploadPayBatchRows);
  const addRow = useServerFn(addPayBatchRow);
  const removeRow = useServerFn(removePayBatchRow);
  const submit = useServerFn(submitPayBatch);
  const decide = useServerFn(decidePayBatch);
  const loadFunding = useServerFn(loadPayBatchFunding);
  const checkLoad = useServerFn(checkPayBatchLoad);

  const fileRef = useRef<HTMLInputElement>(null);
  const [manual, setManual] = useState<BatchRowInput | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["pay-batch", batchId],
    queryFn: () => get({ data: { batchId } }),
  });

  const loadCheck = useQuery({
    queryKey: ["pay-batch-load-check", batchId],
    enabled: data?.batch?.status === "university_approved",
    queryFn: () => checkLoad({ data: { batchId } }),
  });
  const blockedCategories = (loadCheck.data?.categories ?? []).filter((c) => !c.accepted);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["pay-batch", batchId] });
    qc.invalidateQueries({ queryKey: ["pay-batches"] });
  };

  const uploadFile = useMutation({
    mutationFn: async (file: File) => {
      const rows = parseUploadCsv(await file.text());
      if (!rows.length) throw new Error("That file has no data rows.");
      return upload({ data: { batchId, rows } });
    },
    onSuccess: (r) => {
      if (r.rejected)
        toast.warning(
          `${r.accepted} line(s) accepted, ${r.rejected} rejected. Download the error report.`,
        );
      else toast.success(`${r.accepted} line(s) accepted with no errors.`);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const addManual = useMutation({
    mutationFn: () => addRow({ data: { batchId, row: manual! } }),
    onSuccess: () => {
      toast.success("Student added to the batch.");
      setManual(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (itemId: string) => removeRow({ data: { batchId, itemId } }),
    onSuccess: () => {
      toast.success("Line removed.");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submitBatch = useMutation({
    mutationFn: () => submit({ data: { batchId } }),
    onSuccess: (r) => {
      toast.success(`${r.lines} line(s) sent for university approval.`);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const decision = useMutation({
    mutationFn: (v: { decision: "approve" | "reject"; reason?: string }) =>
      decide({ data: { batchId, decision: v.decision, reason: v.reason ?? null } }),
    onSuccess: (r) => {
      toast.success(
        r.status === "university_approved"
          ? "Batch approved."
          : "Batch sent back to the university.",
      );
      setRejecting(false);
      setReason("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const load = useMutation({
    mutationFn: () => loadFunding({ data: { batchId } }),
    onSuccess: (r) => {
      if (r.failures.length) {
        toast.warning(
          `${r.loaded} student account(s) funded. ${r.failures.length} line(s) skipped: ` +
            r.failures
              .slice(0, 3)
              .map((f) => `${f.name} — ${f.category} (${f.reason})`)
              .join("; ") +
            (r.failures.length > 3 ? "…" : ""),
        );
      } else {
        toast.success(
          `${r.loaded} student account(s) funded. Students and funders have been notified.`,
        );
      }
      loadCheck.refetch();
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const totals = useMemo(() => {
    const items = data?.items ?? [];
    return {
      count: items.length,
      amount: items.reduce(
        (total, item) => total + Number(item.approved_amount ?? item.amount ?? 0),
        0,
      ),
      carried: items.filter((item) => item.carried_forward).length,
    };
  }, [data]);

  if (isLoading || !data) {
    return (
      <div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="mr-1 h-4 w-4" /> All months
        </Button>
        <Card className="mt-4">
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Loading…
          </CardContent>
        </Card>
      </div>
    );
  }

  const b = data.batch;
  const editable = ["draft", "changes_uploaded", "validated", "rejected", "under_review"].includes(
    b.status,
  );

  return (
    <div>
      <Button variant="ghost" size="sm" onClick={onBack} className="mb-2">
        <ArrowLeft className="mr-1 h-4 w-4" /> All months
      </Button>

      <PageHeader
        title={`${b.universityName} — ${b.periodLabel}`}
        description={`${b.reference} · ${totals.count} funded student${totals.count === 1 ? "" : "s"} · ${money(totals.amount)}${
          totals.carried ? ` · ${totals.carried} carried forward` : ""
        }`}
        actions={<StatusBadge status={b.status} />}
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {editable && (
          <>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadFile.mutate(f);
                e.target.value = "";
              }}
            />
            <Button
              size="sm"
              onClick={() => fileRef.current?.click()}
              disabled={uploadFile.isPending}
            >
              <Upload className="mr-1 h-4 w-4" /> Upload funding file
            </Button>
            <Button size="sm" variant="outline" onClick={() => setManual({ ...BLANK_ROW })}>
              <Plus className="mr-1 h-4 w-4" /> Add one student
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => downloadText("grow-link-pay-template.csv", templateCsv())}
            >
              <Download className="mr-1 h-4 w-4" /> Download template
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => submitBatch.mutate()}
              disabled={submitBatch.isPending}
            >
              <Send className="mr-1 h-4 w-4" /> Submit for approval
            </Button>
          </>
        )}
        {b.status === "awaiting_university_approval" && (
          <>
            <Button
              size="sm"
              onClick={() => decision.mutate({ decision: "approve" })}
              disabled={decision.isPending}
            >
              <CheckCircle2 className="mr-1 h-4 w-4" /> Approve batch
            </Button>
            <Button size="sm" variant="outline" onClick={() => setRejecting(true)}>
              <XCircle className="mr-1 h-4 w-4" /> Send back
            </Button>
          </>
        )}
        {b.status === "university_approved" && (
          <Button
            size="sm"
            onClick={() => load.mutate()}
            disabled={load.isPending || loadCheck.isLoading || blockedCategories.length > 0}
          >
            <Wallet className="mr-1 h-4 w-4" /> Load into student accounts
          </Button>
        )}
        {data.errors.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              downloadText(
                `${b.reference}-errors.csv`,
                errorReportCsv(
                  data.errors.map((error) => ({
                    row: error.row_number,
                    field: error.field ?? "Unknown field",
                    reason: error.reason,
                    correction: error.correction ?? "",
                  })),
                ),
              )
            }
          >
            <FileWarning className="mr-1 h-4 w-4" /> Error report ({data.errors.length})
          </Button>
        )}
      </div>

      {b.status === "university_approved" && loadCheck.data && (
        <Card
          className={`mb-4 ${blockedCategories.length ? "border-destructive/50" : "border-success/40"}`}
        >
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Pre-load check</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="text-muted-foreground">
              {loadCheck.data.ready} of {loadCheck.data.total} approved line(s) can be loaded into
              student accounts.
            </p>
            <div className="flex flex-wrap gap-2">
              {loadCheck.data.categories.map((c) => (
                <Badge key={c.category} variant={c.accepted ? "secondary" : "destructive"}>
                  {c.category} · {c.count} {c.accepted ? "" : "not accepted"}
                </Badge>
              ))}
            </div>
            {blockedCategories.length > 0 && (
              <p className="text-destructive">
                Loading is blocked until every line uses a funding category student accounts accept.
              </p>
            )}
            {loadCheck.data.problems.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                {loadCheck.data.problems.slice(0, 8).map((p) => (
                  <li key={p.itemId}>
                    {p.name} — {p.category}: {p.reason}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {b.decisionReason && (
        <Card className="mb-4 border-warning/40">
          <CardContent className="py-3 text-sm">
            <b>Decision note:</b> {b.decisionReason}
          </CardContent>
        </Card>
      )}

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="text-base">Funded students</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {data.items.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-muted-foreground">
              Nothing loaded yet. Upload the funding file or add students one at a time.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2">Student</th>
                    <th className="px-4 py-2">Category</th>
                    <th className="px-4 py-2">Paid to</th>
                    <th className="px-4 py-2 text-right">Amount</th>
                    <th className="px-4 py-2">Reference</th>
                    <th className="px-4 py-2">State</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr key={item.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-2">
                        <div className="font-medium">{item.full_name}</div>
                        <div className="text-xs text-muted-foreground">
                          {item.student_number ?? item.id_number ?? "—"}
                          {item.carried_forward ? " · carried forward" : ""}
                          {!item.student_id ? " · no matching student record" : ""}
                        </div>
                      </td>
                      <td className="px-4 py-2 capitalize">{item.category}</td>
                      <td className="px-4 py-2">{item.beneficiary_name ?? "Student account"}</td>
                      <td className="px-4 py-2 text-right">
                        {money(Number(item.approved_amount ?? item.amount))}
                      </td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        {item.sponsor_reference}
                      </td>
                      <td className="px-4 py-2 capitalize">{item.status}</td>
                      <td className="px-4 py-2 text-right">
                        {editable && (
                          <Button size="sm" variant="ghost" onClick={() => remove.mutate(item.id)}>
                            Remove
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {data.errors.length > 0 && (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle className="text-base">Lines that need correcting</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.errors.slice(0, 25).map((error) => (
              <div key={error.id} className="rounded-md border border-border p-2 text-xs">
                <b>
                  Row {error.row_number} · {error.field}
                </b>{" "}
                — {error.reason}
                <div className="text-muted-foreground">Fix: {error.correction}</div>
              </div>
            ))}
            {data.errors.length > 25 && (
              <p className="text-xs text-muted-foreground">
                Showing 25 of {data.errors.length}. Download the error report for the full list.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Activity</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.events.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
          ) : (
            data.events.map((event) => (
              <p key={event.id} className="text-xs text-muted-foreground">
                {new Date(event.created_at).toLocaleString("en-ZA")} —{" "}
                {String(event.action).replace(/_/g, " ")}
              </p>
            ))
          )}
        </CardContent>
      </Card>

      <Dialog open={!!manual} onOpenChange={(v) => !v && setManual(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add one funded student</DialogTitle>
            <DialogDescription>
              Everything marked as required is checked before the line is saved.
            </DialogDescription>
          </DialogHeader>
          {manual && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Full name"
                value={manual.fullName}
                onChange={(v) => setManual({ ...manual, fullName: v })}
              />
              <Field
                label="Student number"
                value={manual.studentNumber}
                onChange={(v) => setManual({ ...manual, studentNumber: v })}
              />
              <Field
                label="ID or passport"
                value={manual.idNumber}
                onChange={(v) => setManual({ ...manual, idNumber: v })}
              />
              <Field
                label="Mobile number"
                value={manual.mobileNumber}
                onChange={(v) => setManual({ ...manual, mobileNumber: v })}
              />
              <Field
                label="Email address"
                value={manual.email}
                onChange={(v) => setManual({ ...manual, email: v })}
              />
              <div className="space-y-1.5">
                <Label>Funding category</Label>
                <Select
                  value={String(manual.category)}
                  onValueChange={(v) => setManual({ ...manual, category: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="accommodation">Accommodation</SelectItem>
                    <SelectItem value="living">Living allowance</SelectItem>
                    <SelectItem value="transport">Transport allowance</SelectItem>
                    <SelectItem value="tuition">Tuition fees</SelectItem>
                    <SelectItem value="books">Books and materials</SelectItem>
                    <SelectItem value="other">Other approved expense</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Field
                label="Monthly amount"
                value={String(manual.amount ?? "")}
                onChange={(v) => setManual({ ...manual, amount: v })}
              />
              <Field
                label="Start date (YYYY-MM-DD)"
                value={manual.startDate}
                onChange={(v) => setManual({ ...manual, startDate: v })}
              />
              <Field
                label="Institution or provider name"
                value={manual.beneficiaryName}
                onChange={(v) => setManual({ ...manual, beneficiaryName: v })}
              />
              <Field
                label="Invoice reference"
                value={manual.invoiceReference ?? ""}
                onChange={(v) => setManual({ ...manual, invoiceReference: v })}
              />
              <Field
                label="Academic term"
                value={manual.academicTerm}
                onChange={(v) => setManual({ ...manual, academicTerm: v })}
              />
              <Field
                label="Sponsor reference"
                value={manual.sponsorReference}
                onChange={(v) => setManual({ ...manual, sponsorReference: v })}
              />
              <Field
                label="Payment purpose"
                value={manual.paymentPurpose}
                onChange={(v) => setManual({ ...manual, paymentPurpose: v })}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setManual(null)}>
              Cancel
            </Button>
            <Button onClick={() => addManual.mutate()} disabled={addManual.isPending}>
              Add student
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={rejecting} onOpenChange={setRejecting}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send the batch back</DialogTitle>
            <DialogDescription>
              The university will see this reason and can correct and resubmit.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={4}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why is this batch being sent back?"
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRejecting(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => decision.mutate({ decision: "reject", reason })}
              disabled={reason.trim().length < 10 || decision.isPending}
            >
              Send back
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | undefined;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
