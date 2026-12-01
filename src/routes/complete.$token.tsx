import { StampedCameraButton } from "@/components/stamped-camera";
import { GALLERY_PHOTO_REFUSED, isImageFile, photoTitle } from "@/lib/photo-stamp";
import { JobStatusTimeline } from "@/components/job-status-timeline";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { BackButton } from "@/components/back-button";
import { useServerFn } from "@tanstack/react-start";
import {
  notifyMaintenanceCompletedByToken,
  type CompletionNotifyResult,
} from "@/lib/maintenance-completion-notify.functions";
import { submitProviderInvoice } from "@/lib/provider-invoice.functions";
import {
  CheckCircle2, Loader2, Wrench, MapPin, User, AlertCircle, Upload, X, PlayCircle, PackageSearch, CalendarClock, ImageIcon, HandshakeIcon,
  ReceiptText, FileSignature, ClipboardList,
} from "lucide-react";

export const Route = createFileRoute("/complete/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Update maintenance job" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CompletePage,
});

type Req = {
  id: string;
  title: string;
  description: string | null;
  priority: string;
  status: string;
  category: string;
  area_type: string | null;
  common_area: string | null;
  accommodation_name: string | null;
  room_number: string | null;
  reporter_name: string | null;
  reporter_role: string | null;
  provider_name: string | null;
  provider_notes: string | null;
  completed_at: string | null;
  completed_by_name: string | null;
  created_at: string;
  due_at: string | null;
  photo_count: number | null;
  provider_acknowledged_at?: string | null;
  provider_accepted_by?: string | null;
  quote_amount?: number | null;
  quote_notes?: string | null;
  quote_status?: string | null;
  quote_submitted_at?: string | null;
  quote_decided_at?: string | null;
  quote_decision_notes?: string | null;
  job_card_number?: string | null;
  invoice_number?: string | null;
  invoice_amount?: number | null;
  invoice_vat_amount?: number | null;
  invoice_submitted_at?: string | null;
  payment_request_id?: string | null;
  payment_request_reference?: string | null;
  payment_request_status?: string | null;
  provider_on_retainer?: boolean | null;
  quote_materials_amount?: number | null;
  quote_labour_amount?: number | null;
  invoice_materials_amount?: number | null;
  invoice_labour_amount?: number | null;
};

const money = (n: number | null | undefined) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type ProviderStatus = "in_progress" | "awaiting_parts" | "completed";

const STATUS_OPTIONS: Array<{ value: ProviderStatus; label: string; hint: string; icon: typeof PlayCircle }> = [
  { value: "in_progress", label: "In progress", hint: "On site / work started", icon: PlayCircle },
  { value: "awaiting_parts", label: "Awaiting parts", hint: "Waiting on materials or a supplier", icon: PackageSearch },
  { value: "completed", label: "Completed", hint: "Work is finished — notifies everyone", icon: CheckCircle2 },
];

const statusClass = (s: string) =>
  s === "completed" ? "bg-success-soft text-success-ink border-success-soft"
    : s === "awaiting_parts" ? "bg-warning-soft text-warning border-warning-soft"
    : s === "in_progress" ? "bg-info-soft text-info border-info-soft"
    : "bg-muted text-foreground";

function CompletePage() {
  const { token } = Route.useParams();
  const qc = useQueryClient();
  const notifyCompleted = useServerFn(notifyMaintenanceCompletedByToken);
  const submitInvoice = useServerFn(submitProviderInvoice);
  const [notes, setNotes] = useState("");
  const [name, setName] = useState("");
  const [cost, setCost] = useState("");
  const [status, setStatus] = useState<ProviderStatus>("in_progress");
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [quoteAmount, setQuoteAmount] = useState("");
  const [quoteLabour, setQuoteLabour] = useState("");
  const [quoteNotes, setQuoteNotes] = useState("");
  const [invNumber, setInvNumber] = useState("");
  const [invAmount, setInvAmount] = useState("");
  const [invLabour, setInvLabour] = useState("");
  const [invVat, setInvVat] = useState("");
  const [invFile, setInvFile] = useState<File | null>(null);
  const invFileRef = useRef<HTMLInputElement>(null);

  const q = useQuery({
    queryKey: ["provider-req", token],
    queryFn: async (): Promise<Req | null> => {
      const { data, error } = await (supabase as any).rpc("provider_get_maintenance_request", { _token: token });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return (row ?? null) as Req | null;
    },
  });

  const req = q.data ?? null;
  const alreadyDone = req?.status === "completed";

  useEffect(() => {
    if (req && (req.status === "in_progress" || req.status === "awaiting_parts")) {
      setStatus(req.status as ProviderStatus);
    }
  }, [req?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const addFiles = (list: FileList | File[] | null) => {
    if (!list) return;
    const picked = Array.from(list).filter((f) => f.type.startsWith("image/") && f.size <= 10 * 1024 * 1024);
    if (picked.length !== list.length) toast.error("Only images up to 10MB can be attached");
    setFiles((prev) => [...prev, ...picked].slice(0, 12));
  };

  const uploadPhotos = async () => {
    if (files.length === 0) return 0;
    setUploading(true);
    try {
      const paths: string[] = [];
      for (const file of files) {
        const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `provider/${token}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error } = await supabase.storage.from("maintenance-photos").upload(path, file, {
          contentType: file.type,
          upsert: false,
        });
        if (error) throw error;
        paths.push(path);
      }
      const { error: linkErr } = await (supabase as any).rpc("provider_add_maintenance_photos", {
        _token: token,
        _paths: paths,
      });
      if (linkErr) throw linkErr;
      setFiles([]);
      if (fileRef.current) fileRef.current.value = "";
      return paths.length;
    } finally {
      setUploading(false);
    }
  };

  const submit = useMutation({
    mutationFn: async () => {
      if (status === "completed" && files.length === 0 && !(req?.photo_count ?? 0)) {
        // photos are encouraged but not blocking
      }
      const uploaded = await uploadPhotos();
      const { error } = await (supabase as any).rpc("provider_update_maintenance_status", {
        _token: token,
        _status: status,
        _notes: notes || null,
        _completed_by_name: name || null,
        _final_cost: cost ? Number(cost) : null,
      });
      if (error) throw error;
      let notified = 0;
      if (status === "completed") {
        // Send the student + original reporter the completion details and photos.
        try {
          const res = (await notifyCompleted({ data: { token } })) as CompletionNotifyResult | null;
          notified = res?.recipients?.filter((r) => r.sent).length ?? 0;
        } catch (e) {
          console.error("Completion notice failed", e);
        }
      }
      return { uploaded, notified };
    },
    onSuccess: ({ uploaded, notified }: { uploaded: number; notified: number }) => {
      const label = STATUS_OPTIONS.find((s) => s.value === status)?.label ?? "Updated";
      toast.success(
        `Job updated to “${label}”${uploaded ? ` with ${uploaded} photo${uploaded === 1 ? "" : "s"}` : ""}.` +
          (notified ? ` Notified ${notified} recipient${notified === 1 ? "" : "s"}.` : ""),
      );
      qc.invalidateQueries({ queryKey: ["provider-req", token] });
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not submit"),
  });

  const photosOnly = useMutation({
    mutationFn: uploadPhotos,
    onSuccess: (n) => {
      if (n) toast.success(`${n} photo${n === 1 ? "" : "s"} attached`);
      qc.invalidateQueries({ queryKey: ["provider-req", token] });
    },
    onError: (e: Error) => toast.error(e.message ?? "Upload failed"),
  });

  const acceptJob = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).rpc("provider_acknowledge_maintenance_request", {
        _token: token,
        _accepted_by: name || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Job accepted — the building manager has been notified.");
      setStatus("in_progress");
      qc.invalidateQueries({ queryKey: ["provider-req", token] });
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not accept this job"),
  });

  const onRetainer = req?.provider_on_retainer === true;

  const sendQuote = useMutation({
    mutationFn: async () => {
      const materials = Number(quoteAmount || 0);
      const labour = onRetainer ? 0 : Number(quoteLabour || 0);
      if (!Number.isFinite(materials) || materials < 0) throw new Error("Enter the materials amount");
      if (!Number.isFinite(labour) || labour < 0) throw new Error("Enter the labour amount");
      if (materials + labour <= 0) throw new Error("Enter the quotation amount");
      const { error } = await (supabase as any).rpc("provider_submit_quote", {
        _token: token,
        _amount: materials + labour,
        _notes: quoteNotes || null,
        _by: name || null,
        _materials: materials,
        _labour: labour,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Quotation sent to the building manager.");
      setQuoteAmount("");
      setQuoteLabour("");
      setQuoteNotes("");
      qc.invalidateQueries({ queryKey: ["provider-req", token] });
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not send the quotation"),
  });

  const sendInvoice = useMutation({
    mutationFn: async () => {
      const materials = Number(invAmount || 0);
      const labour = onRetainer ? 0 : Number(invLabour || 0);
      const amount = materials + labour;
      if (!invNumber.trim()) throw new Error("Enter your invoice number");
      if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter the invoice amount");
      let fileBase64: string | null = null;
      if (invFile) {
        const buf = new Uint8Array(await invFile.arrayBuffer());
        let bin = "";
        for (let i = 0; i < buf.length; i += 1) bin += String.fromCharCode(buf[i]!);
        fileBase64 = btoa(bin);
      }
      return (await submitInvoice({
        data: {
          token,
          invoiceNumber: invNumber.trim(),
          amount,
          vatAmount: invVat ? Number(invVat) : 0,
          materialsAmount: materials,
          labourAmount: labour,
          submittedBy: name || null,
          fileName: invFile?.name ?? null,
          fileBase64,
          mimeType: invFile?.type ?? null,
        },
      })) as { paymentRequestId: string; reference: string | null };
    },
    onSuccess: (res) => {
      toast.success(`Invoice received — payment request ${res.reference ?? ""} raised for signing.`);
      setInvFile(null);
      if (invFileRef.current) invFileRef.current.value = "";
      qc.invalidateQueries({ queryKey: ["provider-req", token] });
    },
    onError: (e: Error) => toast.error(e.message ?? "Could not submit the invoice"),
  });

  const location = useMemo(() => {
    if (!req) return "";
    const parts = [req.accommodation_name, req.room_number ? `Room ${req.room_number}` : null, req.common_area].filter(Boolean);
    return parts.join(" · ");
  }, [req]);

  const PhotoPicker = (
    <div className="space-y-2">
      <Label>Photos of the work {status === "completed" ? "(completion evidence)" : "(optional)"}</Label>
      <StampedCameraButton
        multiple jobToken={token} context="Contractor job" size="default" className="w-full"
        onCapture={(f) => addFiles(f)}
      />
      {previews.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {previews.map((src, i) => (
            <div key={src} className="relative group">
              <img src={src} alt={`Photo ${i + 1} to upload`} className="h-24 w-full object-cover rounded-md border" />
              <button
                type="button"
                onClick={() => setFiles((prev) => prev.filter((_, idx) => idx !== i))}
                className="absolute top-1 right-1 rounded-full bg-background/90 border p-1"
                title="Remove"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {(req?.photo_count ?? 0) > 0 ? (
        <p className="text-xs text-muted-foreground inline-flex items-center gap-1">
          <ImageIcon className="h-3 w-3" /> {req?.photo_count} photo{req?.photo_count === 1 ? "" : "s"} already on this job.
        </p>
      ) : null}
    </div>
  );

  return (
    <div className="min-h-screen bg-muted/30 py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-4">
        <BackButton fallbackTo="/" />
        <div className="flex items-center gap-2 text-primary">
          <Wrench className="h-5 w-5" />
          <div className="font-serif text-lg font-semibold">Maintenance job</div>
        </div>

        {q.isLoading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : q.isError || !req ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" /> Link not valid
              </CardTitle>
              <CardDescription>This job link is invalid or has expired. Contact the building manager for a new one.</CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-xl">{req.title}</CardTitle>
                  <Badge variant="outline" className="capitalize">{req.priority}</Badge>
                  <Badge variant="outline" className={`capitalize ${statusClass(req.status)}`}>{req.status.replaceAll("_", " ")}</Badge>
                </div>
                {location ? (
                  <CardDescription className="flex items-center gap-1 mt-1">
                    <MapPin className="h-3.5 w-3.5" /> {location}
                  </CardDescription>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {req.description ? <p className="whitespace-pre-wrap">{req.description}</p> : null}
                <div className="grid sm:grid-cols-2 gap-2 text-xs text-muted-foreground">
                  <div>Category: <span className="text-foreground capitalize">{req.category.replaceAll("_", " ")}</span></div>
                  {req.due_at ? (
                    <div className="inline-flex items-center gap-1">
                      <CalendarClock className="h-3 w-3" /> Due: <span className="text-foreground">{new Date(req.due_at).toLocaleString()}</span>
                    </div>
                  ) : null}
                  {req.reporter_name ? (
                    <div className="inline-flex items-center gap-1">
                      <User className="h-3 w-3" /> Raised by: <span className="text-foreground">{req.reporter_name}</span>
                      {req.reporter_role ? <span className="capitalize">({req.reporter_role})</span> : null}
                    </div>
                  ) : null}
                  {req.provider_name ? <div>Assigned: <span className="text-foreground">{req.provider_name}</span></div> : null}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Job progress</CardTitle>
                <CardDescription>Where this job stands, from report to invoice.</CardDescription>
              </CardHeader>
              <CardContent>
                <JobStatusTimeline
                  job={{
                    created_at: req.created_at,
                    assigned_provider_id: req.provider_name ? "assigned" : null,
                    provider_acknowledged_at: req.provider_acknowledged_at ?? null,
                    quote_submitted_at: req.quote_submitted_at ?? null,
                    quote_decided_at: req.quote_decided_at ?? null,
                    quote_status: req.quote_status ?? null,
                    completed_at: req.completed_at,
                    invoice_submitted_at: req.invoice_submitted_at ?? null,
                    status: req.status,
                  }}
                />
              </CardContent>
            </Card>

            {!alreadyDone && !req.provider_acknowledged_at ? (
              <Card className="border-primary/40 bg-primary/5">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <HandshakeIcon className="h-5 w-5 text-primary" /> Accept this job
                  </CardTitle>
                  <CardDescription>
                    Confirm you have received this request and will attend to it. The job moves to “In progress” and the building
                    manager and the person who reported it are notified.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <Label htmlFor="accept-name">Your name (optional)</Label>
                    <Input id="accept-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Technician accepting the job" />
                  </div>
                  <Button className="w-full" size="lg" onClick={() => acceptJob.mutate()} disabled={acceptJob.isPending}>
                    {acceptJob.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <HandshakeIcon className="h-4 w-4 mr-2" />}
                    Acknowledge & accept job
                  </Button>
                </CardContent>
              </Card>
            ) : null}

            {req.provider_acknowledged_at ? (
              <p className="text-xs text-muted-foreground inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-success-ink" />
                Accepted{req.provider_accepted_by ? ` by ${req.provider_accepted_by}` : ""} on{" "}
                {new Date(req.provider_acknowledged_at).toLocaleString()}
              </p>
            ) : null}

            {/* Job card + quotation */}
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ClipboardList className="h-5 w-5 text-primary" /> Job card
                  </CardTitle>
                  {req.job_card_number ? <Badge variant="outline">{req.job_card_number}</Badge> : null}
                </div>
                <CardDescription>
                  Send your quotation for approval before you start. The building manager accepts or declines it.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {onRetainer ? (
                  <p className="rounded-md border border-info-soft bg-info-soft text-info text-sm p-3">
                    You are on a monthly maintenance retainer for this building, so labour is already covered — quote and
                    invoice for materials only.
                  </p>
                ) : null}
                {req.quote_status && req.quote_status !== "none" ? (
                  <div className="rounded-md border p-3 text-sm space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{money(req.quote_amount)}</span>
                      <Badge
                        variant="outline"
                        className={
                          req.quote_status === "approved"
                            ? "bg-success-soft text-success-ink border-success-soft"
                            : req.quote_status === "declined"
                              ? "bg-destructive/10 text-destructive"
                              : "bg-warning-soft text-warning border-warning-soft"
                        }
                      >
                        {req.quote_status === "submitted" ? "Awaiting approval" : req.quote_status}
                      </Badge>
                    </div>
                    {req.quote_materials_amount != null || req.quote_labour_amount != null ? (
                      <p className="text-xs text-muted-foreground">
                        Materials {money(req.quote_materials_amount)} · Labour{" "}
                        {onRetainer ? "covered by retainer" : money(req.quote_labour_amount)}
                      </p>
                    ) : null}
                    {req.quote_notes ? <p className="text-muted-foreground whitespace-pre-wrap">{req.quote_notes}</p> : null}
                    {req.quote_decision_notes ? (
                      <p className="text-xs text-muted-foreground">Manager’s note: {req.quote_decision_notes}</p>
                    ) : null}
                    {req.quote_submitted_at ? (
                      <p className="text-xs text-muted-foreground">Sent {new Date(req.quote_submitted_at).toLocaleString()}</p>
                    ) : null}
                  </div>
                ) : null}

                {req.quote_status !== "approved" ? (
                  <div className="space-y-3">
                    <div className="grid sm:grid-cols-3 gap-3">
                      <div>
                        <Label htmlFor="quote-amount">Materials (ZAR, VAT incl.)</Label>
                        <Input
                          id="quote-amount" type="number" step="0.01" min="0"
                          value={quoteAmount} onChange={(e) => setQuoteAmount(e.target.value)} placeholder="0.00"
                        />
                      </div>
                      <div>
                        <Label htmlFor="quote-labour">Labour (ZAR, VAT incl.)</Label>
                        <Input
                          id="quote-labour" type="number" step="0.01" min="0" disabled={onRetainer}
                          value={onRetainer ? "" : quoteLabour} onChange={(e) => setQuoteLabour(e.target.value)}
                          placeholder={onRetainer ? "Covered by retainer" : "0.00"}
                        />
                      </div>
                      <div>
                        <Label htmlFor="quote-by">Your name</Label>
                        <Input id="quote-by" value={name} onChange={(e) => setName(e.target.value)} placeholder="Who is quoting" />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="quote-notes">What the quote covers</Label>
                      <Textarea
                        id="quote-notes" rows={3} value={quoteNotes} onChange={(e) => setQuoteNotes(e.target.value)}
                        placeholder="Labour, parts, call-out fee…"
                      />
                    </div>
                    <Button className="w-full" onClick={() => sendQuote.mutate()} disabled={sendQuote.isPending}>
                      {sendQuote.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FileSignature className="h-4 w-4 mr-2" />}
                      {req.quote_status === "submitted" ? "Send a revised quotation" : "Send quotation"}
                    </Button>
                  </div>
                ) : (
                  <p className="text-sm text-success-ink inline-flex items-center gap-1">
                    <CheckCircle2 className="h-4 w-4" /> Quotation approved — you may carry out the work.
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Invoice → payment request */}
            {alreadyDone || req.invoice_submitted_at ? (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ReceiptText className="h-5 w-5 text-primary" /> Your invoice
                  </CardTitle>
                  <CardDescription>
                    Upload your invoice for this closed job. A payment request is raised for the manager to sign and the landlord to approve.
                    Grow-Link charges a 3% platform fee on approved invoices — on R10 000 that is R300, leaving R9 700 payable to you.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {req.invoice_submitted_at ? (
                    <div className="rounded-md border p-3 text-sm space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">Invoice {req.invoice_number}</span>
                        <span>{money((req.invoice_amount ?? 0) + (req.invoice_vat_amount ?? 0))}</span>
                      </div>
                      {req.invoice_materials_amount != null || req.invoice_labour_amount != null ? (
                        <p className="text-xs text-muted-foreground">
                          Materials {money(req.invoice_materials_amount)} · Labour{" "}
                          {onRetainer ? "covered by retainer" : money(req.invoice_labour_amount)}
                        </p>
                      ) : null}
                      <p className="text-xs text-muted-foreground">
                        Submitted {new Date(req.invoice_submitted_at).toLocaleString()}
                      </p>
                      {req.payment_request_reference ? (
                        <p className="text-xs">
                          Payment request <span className="font-medium">{req.payment_request_reference}</span> —{" "}
                          {req.payment_request_status === "draft"
                            ? "waiting for the manager’s signature"
                            : req.payment_request_status === "submitted"
                              ? "signed by the manager, waiting for landlord approval"
                              : req.payment_request_status === "approved"
                                ? "approved — payment scheduled"
                                : req.payment_request_status === "paid"
                                  ? "paid"
                                  : "declined"}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div>
                          <Label htmlFor="inv-no">Invoice number</Label>
                          <Input id="inv-no" value={invNumber} onChange={(e) => setInvNumber(e.target.value)} placeholder="INV-1042" />
                        </div>
                        <div>
                          <Label htmlFor="inv-vat">VAT</Label>
                          <Input id="inv-vat" type="number" step="0.01" min="0" value={invVat} onChange={(e) => setInvVat(e.target.value)} placeholder="0.00" />
                        </div>
                        <div>
                          <Label htmlFor="inv-amt">Materials excl. VAT</Label>
                          <Input id="inv-amt" type="number" step="0.01" min="0" value={invAmount} onChange={(e) => setInvAmount(e.target.value)} placeholder="0.00" />
                        </div>
                        <div>
                          <Label htmlFor="inv-lab">Labour excl. VAT</Label>
                          <Input
                            id="inv-lab" type="number" step="0.01" min="0" disabled={onRetainer}
                            value={onRetainer ? "" : invLabour} onChange={(e) => setInvLabour(e.target.value)}
                            placeholder={onRetainer ? "Covered by retainer" : "0.00"}
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label>Invoice (PDF, or take a photo of it)</Label>
                        <input
                          ref={invFileRef} type="file" accept="application/pdf" className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0] ?? null;
                            if (f && isImageFile(f)) { toast.error(GALLERY_PHOTO_REFUSED); e.target.value = ""; return; }
                            setInvFile(f);
                          }}
                        />
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Button type="button" variant="outline" onClick={() => invFileRef.current?.click()}>
                            <Upload className="h-4 w-4 mr-2" /> {invFile ? photoTitle(invFile.name) : "Attach PDF invoice"}
                          </Button>
                          <StampedCameraButton
                            jobToken={token} context="Contractor invoice" size="default" label="Photograph invoice"
                            onCapture={(f) => setInvFile(f[0] ?? null)}
                          />
                        </div>
                      </div>
                      <Button className="w-full" size="lg" onClick={() => sendInvoice.mutate()} disabled={sendInvoice.isPending}>
                        {sendInvoice.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <ReceiptText className="h-4 w-4 mr-2" />}
                        Submit invoice for payment
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : null}


            {alreadyDone ? (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-success-ink">
                    <CheckCircle2 className="h-5 w-5" /> Marked complete
                  </CardTitle>
                  <CardDescription>
                    Completed{req.completed_by_name ? ` by ${req.completed_by_name}` : ""}
                    {req.completed_at ? ` on ${new Date(req.completed_at).toLocaleString()}` : ""}.
                    The building manager and the person who raised the request have been notified.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {req.provider_notes ? (
                    <div>
                      <div className="text-xs uppercase tracking-wide text-muted-foreground mb-1">Your notes</div>
                      <p className="text-sm whitespace-pre-wrap">{req.provider_notes}</p>
                    </div>
                  ) : null}
                  {PhotoPicker}
                  <Button
                    variant="outline"
                    className="w-full"
                    disabled={files.length === 0 || uploading || photosOnly.isPending}
                    onClick={() => photosOnly.mutate()}
                  >
                    {uploading || photosOnly.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
                    Attach more photos
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardHeader>
                  <CardTitle>Update this job</CardTitle>
                  <CardDescription>
                    Set the current status and attach photos. Marking it complete notifies the building manager and the person who raised the request.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label>Job status</Label>
                    <div className="grid gap-2">
                      {STATUS_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = status === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setStatus(opt.value)}
                            className={`w-full text-left border rounded-md p-3 flex items-start gap-3 transition ${active ? "border-primary bg-primary/5" : "hover:bg-muted/40"}`}
                          >
                            <Icon className={`h-4 w-4 mt-0.5 ${active ? "text-primary" : "text-muted-foreground"}`} />
                            <div>
                              <div className="text-sm font-medium">{opt.label}</div>
                              <div className="text-xs text-muted-foreground">{opt.hint}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="name">Your name</Label>
                    <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Technician on the job" />
                  </div>
                  <div>
                    <Label htmlFor="notes">Work done / notes</Label>
                    <Textarea id="notes" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What was fixed, parts ordered, follow-up needed…" />
                  </div>
                  {status === "completed" ? (
                    <div>
                      <Label htmlFor="cost">Final cost (optional)</Label>
                      <Input id="cost" type="number" step="0.01" min="0" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0.00" />
                    </div>
                  ) : null}

                  {PhotoPicker}

                  <Button
                    className="w-full"
                    size="lg"
                    onClick={() => submit.mutate()}
                    disabled={submit.isPending || uploading}
                  >
                    {submit.isPending || uploading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
                    {status === "completed" ? "Mark as complete & notify" : "Save status update"}
                  </Button>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </div>
  );
}
