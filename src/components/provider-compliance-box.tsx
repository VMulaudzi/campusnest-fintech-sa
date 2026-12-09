import { DocumentOrPhotoPicker } from "@/components/document-or-photo-picker";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { complianceDocOrFilter, docBelongsToBuildings } from "@/lib/compliance-doc-scope";
import { useDocumentPreview } from "@/components/document-preview-dialog";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const BUCKET = "partner-verification-docs";
const MAX_BYTES = 15 * 1024 * 1024;
/** A document within this many days of its expiry date is flagged for renewal. */
const WARN_DAYS = 30;

const DOC_TYPES = [
  { value: "business_licence", label: "Business / operating licence", required: true },
  { value: "tax_clearance", label: "Tax clearance certificate", required: true },
  { value: "proof_of_address", label: "Proof of address", required: true },
  { value: "insurance", label: "Property insurance", required: false },
  { value: "fire_safety", label: "Fire safety certificate", required: false },
  { value: "municipal_compliance", label: "Municipal / zoning compliance", required: false },
  { value: "other", label: "Other compliance document", required: false },
] as const;

type DocRow = {
  id: string;
  doc_type: string;
  title: string | null;
  reference_number: string | null;
  file_name: string | null;
  file_path: string | null;
  file_size: number | null;
  issued_on: string | null;
  expires_on: string | null;
  accommodation_id: string | null;
  created_at: string;
};

type Status = "missing" | "valid" | "expiring" | "expired" | "no_expiry";

const daysUntil = (iso: string) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${iso}T00:00:00`).getTime() - today.getTime()) / 86400000);
};

function statusOf(doc: DocRow | undefined): Status {
  if (!doc) return "missing";
  if (!doc.expires_on) return "no_expiry";
  const d = daysUntil(doc.expires_on);
  if (d < 0) return "expired";
  if (d <= WARN_DAYS) return "expiring";
  return "valid";
}

function StatusBadge({ status, expiresOn }: { status: Status; expiresOn?: string | null }) {
  const map: Record<
    Status,
    { label: string; className: string; Icon: React.ComponentType<{ className?: string }> }
  > = {
    missing: {
      label: "Missing",
      className: "border-destructive/40 text-destructive",
      Icon: AlertTriangle,
    },
    expired: {
      label: "Expired",
      className: "border-destructive/40 text-destructive",
      Icon: AlertTriangle,
    },
    expiring: {
      label: expiresOn ? `Renew in ${Math.max(daysUntil(expiresOn), 0)} day(s)` : "Renew soon",
      className: "border-amber-500/50 text-amber-700 dark:text-amber-400",
      Icon: Clock,
    },
    valid: { label: "Valid", className: "border-accent/50 text-accent-ink", Icon: CheckCircle2 },
    no_expiry: { label: "On file", className: "text-muted-foreground", Icon: FileText },
  };
  const s = map[status];
  return (
    <Badge variant="outline" className={`gap-1 font-normal ${s.className}`}>
      <s.Icon className="h-3.5 w-3.5" aria-hidden />
      {s.label}
    </Badge>
  );
}

const dateZA = (v: string | null | undefined) =>
  v
    ? new Date(`${v}T00:00:00`).toLocaleDateString("en-ZA", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

/**
 * Compliance register for an accommodation provider: licences, tax paperwork and
 * proof of address with upload, expiry tracking and renewal reminders.
 */
export function ProviderComplianceBox({
  buildings,
  ownerIds,
}: {
  buildings: { id: string; name: string }[];
  /** Landlords behind these buildings — their company-wide documents count too. */
  ownerIds: string[];
}) {
  const buildingIds = useMemo(() => buildings.map((b) => b.id).sort(), [buildings]);
  const owners = useMemo(() => [...ownerIds].sort(), [ownerIds]);
  const qc = useQueryClient();
  const { preview, previewDialog } = useDocumentPreview();
  const fileRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [docType, setDocType] = useState<string>(DOC_TYPES[0].value);
  const singleBuildingId = buildings.length === 1 ? buildings[0].id : "all";
  const [buildingId, setBuildingId] = useState<string>(singleBuildingId);
  const [reference, setReference] = useState("");
  const [issuedOn, setIssuedOn] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const docsQ = useQuery({
    queryKey: ["provider-compliance-docs", buildingIds, owners],
    queryFn: async () => {
      // Only this building's (or these buildings') paperwork — never another landlord's.
      const scope = complianceDocOrFilter(buildingIds, owners);
      if (!scope) return [] as DocRow[];
      const { data, error } = await supabase
        .from("provider_compliance_documents")
        .select(
          "id, user_id, doc_type, title, reference_number, file_name, file_path, file_size, issued_on, expires_on, accommodation_id, created_at",
        )
        .or(scope)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return ((data ?? []) as unknown as (DocRow & { user_id: string | null })[]).filter((d) =>
        docBelongsToBuildings(d, buildingIds, owners),
      );
    },
  });

  const docs = useMemo(() => docsQ.data ?? [], [docsQ.data]);

  /** Latest document per type — that's the one whose status the box reports. */
  const latestByType = useMemo(() => {
    const m: Record<string, DocRow> = {};
    for (const d of docs) {
      const current = m[d.doc_type];
      const better =
        !current ||
        (d.expires_on ?? "") > (current.expires_on ?? "") ||
        (!d.expires_on && !current.expires_on && d.created_at > current.created_at);
      if (better) m[d.doc_type] = d;
    }
    return m;
  }, [docs]);

  const summary = useMemo(() => {
    const required = DOC_TYPES.filter((t) => t.required);
    let ok = 0;
    let attention = 0;
    for (const t of required) {
      const s = statusOf(latestByType[t.value]);
      if (s === "valid" || s === "no_expiry") ok += 1;
      else attention += 1;
    }
    return { ok, attention, total: required.length };
  }, [latestByType]);

  const reset = () => {
    setReference("");
    setIssuedOn("");
    setExpiresOn("");
    setFile(null);
    setBuildingId(singleBuildingId);
    if (fileRef.current) fileRef.current.value = "";
  };

  const save = useMutation({
    mutationFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) throw new Error("Your session expired — please sign in again.");
      if (!file) throw new Error("Choose a file to upload.");
      if (file.size > MAX_BYTES) throw new Error("File is larger than 15 MB.");

      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${uid}/compliance/${Date.now()}-${safe}`;
      const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });
      if (upErr) throw upErr;

      const { error } = await supabase.from("provider_compliance_documents").insert({
        user_id: uid,
        doc_type: docType,
        title: DOC_TYPES.find((t) => t.value === docType)?.label ?? docType,
        reference_number: reference.trim() || null,
        file_name: file.name,
        file_path: path,
        file_size: file.size,
        mime_type: file.type || null,
        issued_on: issuedOn || null,
        expires_on: expiresOn || null,
        accommodation_id: buildingId === "all" ? null : buildingId,
      });
      if (error) {
        await supabase.storage.from(BUCKET).remove([path]);
        throw error;
      }
    },
    onSuccess: () => {
      toast.success("Compliance document saved.");
      qc.invalidateQueries({ queryKey: ["provider-compliance-docs"] });
      reset();
      setOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (row: DocRow) => {
      const { error } = await supabase
        .from("provider_compliance_documents")
        .delete()
        .eq("id", row.id);
      if (error) throw error;
      if (row.file_path) await supabase.storage.from(BUCKET).remove([row.file_path]);
    },
    onSuccess: () => {
      toast.success("Document removed.");
      qc.invalidateQueries({ queryKey: ["provider-compliance-docs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const buildingName = (id: string | null) => buildings.find((b) => b.id === id)?.name ?? null;

  return (
    <>
      <Card className="mb-6">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
              Compliance &amp; documents
            </CardTitle>
            <CardDescription>
              {buildings.length === 1 ? `For ${buildings[0].name}. ` : ""}Licences, tax paperwork
              and proof of address. We remind you in the portal when a document is within{" "}
              {WARN_DAYS} days of expiring.
            </CardDescription>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">
              {summary.ok}/{summary.total} required in place
              {summary.attention > 0 ? ` · ${summary.attention} need attention` : ""}
            </span>
            <Button
              size="sm"
              className="gap-2"
              onClick={() => {
                reset();
                setOpen(true);
              }}
            >
              <Upload className="h-4 w-4" aria-hidden />
              Upload document
            </Button>
          </div>
        </CardHeader>

        <CardContent className="grid gap-3">
          {docsQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading compliance status…</p>
          ) : (
            DOC_TYPES.filter((t) => t.required || latestByType[t.value]).map((t) => {
              const doc = latestByType[t.value];
              const status = statusOf(doc);
              return (
                <div
                  key={t.value}
                  className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{t.label}</span>
                      {t.required ? (
                        <Badge variant="secondary" className="text-[10px] font-normal">
                          Required
                        </Badge>
                      ) : null}
                      <StatusBadge status={status} expiresOn={doc?.expires_on ?? null} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground break-words">
                      {doc
                        ? [
                            doc.file_name,
                            doc.reference_number ? `Ref ${doc.reference_number}` : null,
                            `Expires ${dateZA(doc.expires_on)}`,
                            buildingName(doc.accommodation_id),
                          ]
                            .filter(Boolean)
                            .join(" · ")
                        : "Not uploaded yet."}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {doc?.file_path ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            preview({
                              kind: "storage",
                              bucket: BUCKET,
                              path: doc.file_path as string,
                            })
                          }
                        >
                          View
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove ${t.label}`}
                          disabled={remove.isPending}
                          onClick={() => remove.mutate(doc)}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </Button>
                      </>
                    ) : null}
                    <Button
                      size="sm"
                      variant={doc ? "ghost" : "outline"}
                      onClick={() => {
                        reset();
                        setDocType(t.value);
                        setOpen(true);
                      }}
                    >
                      {doc ? "Replace" : "Upload"}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) reset();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload compliance document</DialogTitle>
            <DialogDescription>
              PDF, JPG or PNG up to 15 MB. Only you and the Grow-Link review team can open these
              files.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="pc-type">Document type</Label>
              <Select value={docType} onValueChange={setDocType}>
                <SelectTrigger id="pc-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOC_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {buildings.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="pc-building">Applies to</Label>
                <Select value={buildingId} onValueChange={setBuildingId}>
                  <SelectTrigger id="pc-building">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All residences / the company</SelectItem>
                    {buildings.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pc-issued">Issued on</Label>
                <Input
                  id="pc-issued"
                  type="date"
                  value={issuedOn}
                  onChange={(e) => setIssuedOn(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pc-expires">Expires on</Label>
                <Input
                  id="pc-expires"
                  type="date"
                  value={expiresOn}
                  onChange={(e) => setExpiresOn(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pc-ref">Reference number</Label>
              <Input
                id="pc-ref"
                value={reference}
                maxLength={80}
                onChange={(e) => setReference(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pc-file">File</Label>
              <DocumentOrPhotoPicker
                id="pc-file"
                ref={fileRef}
                file={file}
                onPick={setFile}
                context="Compliance document"
                accept="application/pdf,.pdf"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!file || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : null}
              Save document
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {previewDialog}
    </>
  );
}
