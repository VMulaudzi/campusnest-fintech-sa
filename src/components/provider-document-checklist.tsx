import { DocumentOrPhotoPicker } from "@/components/document-or-photo-picker";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  ListChecks,
  Upload,
  X,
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
import { Textarea } from "@/components/ui/textarea";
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

type Requirement = {
  id: string;
  doc_type: string;
  label: string;
  description: string | null;
  is_required: boolean;
  sort_order: number;
};

type DocRow = {
  id: string;
  user_id: string | null;
  doc_type: string;
  title: string | null;
  file_name: string | null;
  file_path: string | null;
  expires_on: string | null;
  review_status: string;
  review_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
};

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-ZA") : "—");

function ReviewBadge({ doc }: { doc: DocRow | undefined }) {
  if (!doc) {
    return (
      <Badge variant="outline" className="gap-1 border-destructive/40 font-normal text-destructive">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Not uploaded
      </Badge>
    );
  }
  if (doc.review_status === "approved") {
    return (
      <Badge variant="outline" className="gap-1 border-accent/50 font-normal text-accent-ink">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Approved
      </Badge>
    );
  }
  if (doc.review_status === "rejected") {
    return (
      <Badge variant="outline" className="gap-1 border-destructive/40 font-normal text-destructive">
        <X className="h-3.5 w-3.5" aria-hidden /> Rejected
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="gap-1 border-amber-500/50 font-normal text-amber-700 dark:text-amber-400"
    >
      <Clock className="h-3.5 w-3.5" aria-hidden /> Waiting for an admin
    </Badge>
  );
}

function useRequirements() {
  return useQuery({
    queryKey: ["provider-doc-requirements"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("provider_document_requirements")
        .select("id, doc_type, label, description, is_required, sort_order")
        .order("sort_order");
      if (error) throw error;
      return (data ?? []) as Requirement[];
    },
  });
}

/**
 * Checklist a service provider sees: exactly which papers we expect, what is
 * still missing, what is waiting on an admin, and why anything was rejected.
 */
export function ProviderDocumentChecklist({
  buildingIds,
  ownerIds,
}: {
  /** Residences this checklist is for; documents of other landlords never show. Omit for "my own documents". */
  buildingIds?: string[];
  /** Landlords behind those residences — their company-wide documents count. */
  ownerIds?: string[];
} = {}) {
  const ids = useMemo(() => [...(buildingIds ?? [])].sort(), [buildingIds]);
  const owners = useMemo(() => [...(ownerIds ?? [])].sort(), [ownerIds]);
  const ownOnly = buildingIds === undefined && ownerIds === undefined;
  const qc = useQueryClient();
  const { preview, previewDialog } = useDocumentPreview();
  const fileRef = useRef<HTMLInputElement>(null);
  const reqQ = useRequirements();

  const [openType, setOpenType] = useState<Requirement | null>(null);
  const [expiresOn, setExpiresOn] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const docsQ = useQuery({
    queryKey: ["provider-checklist-docs", ownOnly ? "own" : "scoped", ids, owners],
    queryFn: async () => {
      if (ownOnly) {
        const { data: auth } = await supabase.auth.getUser();
        const uid = auth.user?.id;
        if (!uid) return [] as DocRow[];
        const { data, error } = await supabase
          .from("provider_compliance_documents")
          .select(
            "id, user_id, doc_type, title, file_name, file_path, expires_on, review_status, review_reason, reviewed_at, created_at",
          )
          .eq("user_id", uid)
          .order("created_at", { ascending: false });
        if (error) throw error;
        return (data ?? []) as unknown as DocRow[];
      }
      const scope = complianceDocOrFilter(ids, owners);
      if (!scope) return [] as DocRow[];
      const { data, error } = await supabase
        .from("provider_compliance_documents")
        .select(
          "id, user_id, accommodation_id, doc_type, title, file_name, file_path, expires_on, review_status, review_reason, reviewed_at, created_at",
        )
        .or(scope)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return ((data ?? []) as unknown as (DocRow & { accommodation_id: string | null })[]).filter(
        (d) => docBelongsToBuildings(d, ids, owners),
      );
    },
  });

  const latest = useMemo(() => {
    const m: Record<string, DocRow> = {};
    for (const d of docsQ.data ?? []) if (!m[d.doc_type]) m[d.doc_type] = d;
    return m;
  }, [docsQ.data]);

  const requirements = reqQ.data ?? [];
  const outstanding = requirements.filter(
    (r) => r.is_required && latest[r.doc_type]?.review_status !== "approved",
  ).length;

  const upload = useMutation({
    mutationFn: async () => {
      if (!openType) throw new Error("Pick a document type.");
      if (!file) throw new Error("Choose a file to upload.");
      if (file.size > MAX_BYTES) throw new Error("File is larger than 15 MB.");
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) throw new Error("Your session expired — please sign in again.");

      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${uid}/checklist/${Date.now()}-${safe}`;
      const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, {
        contentType: file.type || "application/octet-stream",
      });
      if (upErr) throw upErr;

      const { error } = await supabase.from("provider_compliance_documents").insert({
        user_id: uid,
        doc_type: openType.doc_type,
        title: openType.label,
        file_name: file.name,
        file_path: path,
        file_size: file.size,
        mime_type: file.type || null,
        expires_on: expiresOn || null,
        // One residence open: file it against that residence so it shows there.
        accommodation_id: ids.length === 1 ? ids[0] : null,
      });
      if (error) {
        await supabase.storage.from(BUCKET).remove([path]);
        throw error;
      }
    },
    onSuccess: () => {
      toast.success("Document uploaded — an admin will review it.");
      setOpenType(null);
      setFile(null);
      setExpiresOn("");
      if (fileRef.current) fileRef.current.value = "";
      void qc.invalidateQueries({ queryKey: ["provider-checklist-docs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      <Card className="mb-6">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <ListChecks className="h-4 w-4 text-primary" aria-hidden /> Document checklist
            </CardTitle>
            <CardDescription>
              Everything we need before you can be listed and paid. Each item shows whether it is
              approved, waiting on us, or rejected — and why.
            </CardDescription>
          </div>
          <span className="text-xs text-muted-foreground">
            {outstanding === 0
              ? "All required documents approved"
              : `${outstanding} still outstanding`}
          </span>
        </CardHeader>
        <CardContent className="grid gap-3">
          {reqQ.isLoading || docsQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading your checklist…</p>
          ) : (
            requirements.map((r) => {
              const doc = latest[r.doc_type];
              return (
                <div
                  key={r.id}
                  className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{r.label}</span>
                      {r.is_required ? (
                        <Badge variant="secondary" className="text-[10px] font-normal">
                          Required
                        </Badge>
                      ) : null}
                      <ReviewBadge doc={doc} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground break-words">
                      {r.description ?? ""}
                    </p>
                    {doc?.review_status === "rejected" && doc.review_reason ? (
                      <p className="mt-1 text-xs text-destructive">Rejected: {doc.review_reason}</p>
                    ) : null}
                    {doc ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {doc.file_name} · uploaded {when(doc.created_at)}
                        {doc.reviewed_at ? ` · reviewed ${when(doc.reviewed_at)}` : ""}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {doc?.file_path ? (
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
                    ) : null}
                    <Button
                      size="sm"
                      variant={doc ? "ghost" : "outline"}
                      onClick={() => {
                        setOpenType(r);
                        setFile(null);
                        setExpiresOn("");
                      }}
                    >
                      <Upload className="mr-1 h-4 w-4" aria-hidden /> {doc ? "Replace" : "Upload"}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Dialog
        open={openType !== null}
        onOpenChange={(o) => {
          if (!o) setOpenType(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload — {openType?.label}</DialogTitle>
            <DialogDescription>
              PDF or a live photo, up to 15 MB. Only you and the Grow-Link review team can open it.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="pdc-file">File</Label>
              <DocumentOrPhotoPicker
                id="pdc-file"
                ref={fileRef}
                file={file}
                onPick={setFile}
                context="Provider document"
                accept="application/pdf,.pdf"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pdc-expiry">Expiry date (if it has one)</Label>
              <Input
                id="pdc-expiry"
                type="date"
                value={expiresOn}
                onChange={(e) => setExpiresOn(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpenType(null)}>
              Cancel
            </Button>
            <Button onClick={() => upload.mutate()} disabled={upload.isPending}>
              {upload.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null} Upload
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {previewDialog}
    </>
  );
}

/** Admin queue: approve or reject each provider document, always with a reason. */
export function ProviderDocumentReviewQueue() {
  const qc = useQueryClient();
  const { preview, previewDialog } = useDocumentPreview();
  const reqQ = useRequirements();
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const docsQ = useQuery({
    queryKey: ["provider-doc-review-queue"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("provider_compliance_documents")
        .select(
          "id, user_id, doc_type, title, file_name, file_path, expires_on, review_status, review_reason, reviewed_at, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      const rows = (data ?? []) as unknown as DocRow[];
      const ids = [...new Set(rows.map((r) => r.user_id).filter(Boolean))] as string[];
      let people: Record<string, string> = {};
      if (ids.length > 0) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, full_name, email")
          .in("id", ids);
        people = Object.fromEntries(
          (profs ?? []).map((p) => [
            p.id as string,
            (p.full_name as string) || (p.email as string) || "Provider",
          ]),
        );
      }
      return { rows, people };
    },
  });

  const labelFor = (docType: string) =>
    (reqQ.data ?? []).find((r) => r.doc_type === docType)?.label ?? docType.replaceAll("_", " ");

  const review = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const reason = (reasons[id] ?? "").trim();
      if (!approve && !reason)
        throw new Error("Give the provider a reason for rejecting this document.");
      const { error } = await (
        supabase as unknown as {
          rpc: (
            fn: string,
            args: Record<string, unknown>,
          ) => Promise<{ error: { message: string } | null }>;
        }
      ).rpc("review_provider_document", {
        _document_id: id,
        _approve: approve,
        _reason: reason || null,
      });
      if (error) throw new Error(error.message);
      return approve;
    },
    onSuccess: (approve) => {
      toast.success(
        approve ? "Document approved." : "Document rejected — the provider was told why.",
      );
      setReasons({});
      void qc.invalidateQueries({ queryKey: ["provider-doc-review-queue"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = docsQ.data?.rows ?? [];
  const people = docsQ.data?.people ?? {};
  const pending = rows.filter((r) => r.review_status === "pending");

  return (
    <>
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileText className="h-4 w-4 text-primary" aria-hidden /> Provider documents to review
          </CardTitle>
          <CardDescription>
            {pending.length === 0
              ? "Nothing is waiting on you right now."
              : `${pending.length} document(s) waiting for a decision.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {docsQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading documents…</p>
          ) : (
            rows.slice(0, 40).map((d) => (
              <div key={d.id} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{labelFor(d.doc_type)}</span>
                      <ReviewBadge doc={d} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {(d.user_id ? people[d.user_id] : null) ?? "Provider"} · {d.file_name} ·
                      uploaded {when(d.created_at)}
                      {d.expires_on ? ` · expires ${d.expires_on}` : ""}
                    </p>
                    {d.review_reason ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Reason on file: {d.review_reason}
                      </p>
                    ) : null}
                  </div>
                  {d.file_path ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        preview({ kind: "storage", bucket: BUCKET, path: d.file_path as string })
                      }
                    >
                      View
                    </Button>
                  ) : null}
                </div>

                {d.review_status === "pending" ? (
                  <div className="mt-3 space-y-2">
                    <Label htmlFor={`dr-${d.id}`} className="text-xs">
                      Reason (required to reject)
                    </Label>
                    <Textarea
                      id={`dr-${d.id}`}
                      rows={2}
                      value={reasons[d.id] ?? ""}
                      onChange={(e) => setReasons((p) => ({ ...p, [d.id]: e.target.value }))}
                      placeholder="Expired certificate / wrong company name / unreadable scan…"
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => review.mutate({ id: d.id, approve: true })}
                        disabled={review.isPending}
                      >
                        <CheckCircle2 className="mr-1 h-4 w-4" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => review.mutate({ id: d.id, approve: false })}
                        disabled={review.isPending}
                      >
                        <X className="mr-1 h-4 w-4" /> Reject
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {previewDialog}
    </>
  );
}
