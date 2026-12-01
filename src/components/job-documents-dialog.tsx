import { DocumentOrPhotoPicker } from "@/components/document-or-photo-picker";
import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { formatDateTimeSA } from "@/lib/dates";
import { FileText, Upload } from "lucide-react";

type Kind = "quote" | "invoice" | "proof_of_payment";
type Doc = {
  id: string;
  kind: Kind;
  amount: number | null;
  reference: string | null;
  notes: string | null;
  file_path: string | null;
  file_name: string | null;
  status: string;
  decision_note: string | null;
  decided_at: string | null;
  payment_reference: string | null;
  paid_at: string | null;
  created_at: string;
};

const KIND_LABEL: Record<Kind, string> = {
  quote: "Quotation",
  invoice: "Invoice",
  proof_of_payment: "Proof of payment",
};
const STATUS_LABEL: Record<string, string> = {
  submitted: "Awaiting decision",
  approved: "Approved",
  declined: "Declined",
  paid: "Paid",
};

// Supabase types regenerate after the migration; keep the table name untyped here.
const table = () => (supabase as unknown as { from: (t: string) => any }).from("maintenance_job_documents");

const money = (n: number | null) => (n == null ? "—" : `R ${Number(n).toLocaleString("en-ZA", { minimumFractionDigits: 2 })}`);

/**
 * Quotations, invoices and proofs of payment for one maintenance job.
 * `side="contractor"` sends quotes/invoices; `side="landlord"` approves quotes,
 * confirms invoice payments and uploads proof of payment.
 */
export function JobDocumentsDialog({
  requestId,
  requestTitle,
  side,
  trigger,
}: {
  requestId: string;
  requestTitle: string;
  side: "contractor" | "landlord";
  trigger: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const key = ["job-documents", requestId];

  const docsQ = useQuery({
    queryKey: key,
    enabled: open,
    queryFn: async (): Promise<Doc[]> => {
      const { data, error } = await table().select("*").eq("request_id", requestId).order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as Doc[];
    },
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: key });

  const openFile = async (path: string) => {
    const { data, error } = await supabase.storage.from("job-documents").createSignedUrl(path, 300);
    if (error || !data) return toast.error("Couldn't open the file");
    window.open(data.signedUrl, "_blank", "noopener");
  };

  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Record<string, unknown> }) => {
      const { error } = await table().update(patch).eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { toast.success("Saved"); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const docs = docsQ.data ?? [];
  const kinds: Kind[] = side === "contractor" ? ["quote", "invoice"] : ["proof_of_payment"];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Quotes, invoices &amp; payments</DialogTitle>
          <DialogDescription>{requestTitle}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {docsQ.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
          {!docsQ.isLoading && docs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing sent for this job yet.</p>
          ) : null}
          {docs.map((d) => (
            <DocRow key={d.id} d={d} side={side} onOpen={openFile} onUpdate={(patch) => update.mutate({ id: d.id, patch })} busy={update.isPending} />
          ))}
        </div>

        <div className="mt-4 border-t pt-4">
          {side === "contractor" && !docs.some((d) => d.kind === "quote" && d.status === "approved") ? (
            <p className="mb-3 text-xs text-muted-foreground">
              {docs.some((d) => d.kind === "quote" && d.status === "submitted")
                ? "Your quote is awaiting the landlord's decision. You can send an invoice once it's approved."
                : "Send a quote first. You can send an invoice once the landlord approves it."}
            </p>
          ) : null}
          <UploadForm
            requestId={requestId}
            kinds={side === "contractor" && !docs.some((d) => d.kind === "quote" && d.status === "approved") ? ["quote"] : kinds}
            onDone={refresh}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DocRow({
  d, side, onOpen, onUpdate, busy,
}: {
  d: Doc; side: "contractor" | "landlord"; onOpen: (p: string) => void;
  onUpdate: (patch: Record<string, unknown>) => void; busy: boolean;
}) {
  const [note, setNote] = useState("");
  const [payRef, setPayRef] = useState("");
  const canDecideQuote = side === "landlord" && d.kind === "quote" && d.status === "submitted";
  const canPay = side === "landlord" && d.kind === "invoice" && d.status !== "paid" && d.status !== "declined";

  return (
    <div className="rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{KIND_LABEL[d.kind]}</span>
          {d.kind !== "proof_of_payment" ? (
            <Badge variant={d.status === "paid" || d.status === "approved" ? "default" : "outline"}>
              {STATUS_LABEL[d.status] ?? d.status}
            </Badge>
          ) : null}
          <span className="text-sm">{money(d.amount)}</span>
        </div>
        {d.file_path ? (
          <Button size="sm" variant="ghost" onClick={() => onOpen(d.file_path!)}>
            <FileText className="mr-1 h-4 w-4" /> {d.file_name ?? "Open file"}
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {[d.reference ? `Ref ${d.reference}` : null, `Sent ${formatDateTimeSA(d.created_at)}`,
          d.decided_at ? `Decided ${formatDateTimeSA(d.decided_at)}` : null,
          d.paid_at ? `Paid ${formatDateTimeSA(d.paid_at)}` : null,
          d.payment_reference ? `Payment ref ${d.payment_reference}` : null].filter(Boolean).join(" · ")}
      </p>
      {d.notes ? <p className="mt-1 text-sm">{d.notes}</p> : null}
      {d.decision_note ? <p className="mt-1 text-sm text-muted-foreground">Landlord note: {d.decision_note}</p> : null}

      {canDecideQuote ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input className="h-9 flex-1" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <Button size="sm" disabled={busy} onClick={() => onUpdate({ status: "approved", decision_note: note || null })}>Approve quote</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onUpdate({ status: "declined", decision_note: note || null })}>Decline</Button>
        </div>
      ) : null}
      {canPay ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input className="h-9 flex-1" placeholder="Payment reference" value={payRef} onChange={(e) => setPayRef(e.target.value)} />
          <Button size="sm" disabled={busy} onClick={() => onUpdate({ status: "paid", payment_reference: payRef || null })}>Confirm paid</Button>
        </div>
      ) : null}
    </div>
  );
}

function UploadForm({ requestId, kinds, onDone }: { requestId: string; kinds: Kind[]; onDone: () => void }) {
  const [kindState, setKind] = useState<Kind>(kinds[0]!);
  const kind: Kind = kinds.includes(kindState) ? kindState : kinds[0]!;
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const send = useMutation({
    mutationFn: async () => {
      const amt = Number(amount.replace(/[^\d.]/g, ""));
      if (kind !== "proof_of_payment" && !(amt > 0)) throw new Error("Enter the amount");
      if (kind === "proof_of_payment" && !file) throw new Error("Attach the proof of payment");
      let file_path: string | null = null;
      if (file) {
        const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-80);
        file_path = `${requestId}/${crypto.randomUUID()}-${safe}`;
        const { error } = await supabase.storage.from("job-documents").upload(file_path, file);
        if (error) throw new Error(error.message);
      }
      const { error } = await table().insert({
        request_id: requestId,
        kind,
        amount: amt > 0 ? amt : null,
        reference: reference.trim().slice(0, 80) || null,
        notes: notes.trim().slice(0, 1000) || null,
        file_path,
        file_name: file?.name.slice(0, 120) ?? null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(`${KIND_LABEL[kind]} sent`);
      setAmount(""); setReference(""); setNotes(""); setFile(null);
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
      <div className="flex flex-wrap gap-2">
        {kinds.map((k) => (
          <Button key={k} type="button" size="sm" variant={k === kind ? "default" : "outline"} onClick={() => setKind(k)}>
            Send {KIND_LABEL[k].toLowerCase()}
          </Button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`amt-${requestId}`}>Amount (ZAR){kind === "proof_of_payment" ? " — optional" : ""}</Label>
          <Input id={`amt-${requestId}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`ref-${requestId}`}>{kind === "invoice" ? "Invoice number" : "Reference"}</Label>
          <Input id={`ref-${requestId}`} value={reference} onChange={(e) => setReference(e.target.value)} />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`note-${requestId}`}>Notes</Label>
        <Textarea id={`note-${requestId}`} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`file-${requestId}`}>Attach file (PDF or photo)</Label>
        <DocumentOrPhotoPicker id={`file-${requestId}`} file={file} onPick={setFile} context="Job document" accept="application/pdf,.pdf" />
      </div>
      <Button type="submit" disabled={send.isPending} className="justify-self-start">
        <Upload className="mr-1 h-4 w-4" /> {send.isPending ? "Sending…" : `Send ${KIND_LABEL[kind].toLowerCase()}`}
      </Button>
    </form>
  );
}
