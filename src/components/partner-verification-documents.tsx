import { DOCUMENT_ACCEPT, GALLERY_PHOTO_REFUSED, isImageFile, refuseGalleryPhotos } from "@/lib/photo-stamp";
import { StampedCameraButton } from "@/components/stamped-camera";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDocumentPreview } from "@/components/document-preview-dialog";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Download, FileText, Loader2, Trash2, Upload } from "lucide-react";
import type { PartnerKind } from "@/lib/partner-verification";

const BUCKET = "partner-verification-docs";
const MAX_BYTES = 15 * 1024 * 1024;

const DOC_TYPES: Record<PartnerKind, { value: string; label: string }[]> = {
  accommodation_provider: [
    { value: "company_registration", label: "Company registration (CIPC)" },
    { value: "tax_clearance", label: "Tax clearance / VAT certificate" },
    { value: "proof_of_ownership", label: "Proof of ownership or lease" },
    { value: "municipal_compliance", label: "Municipal / zoning compliance" },
    { value: "fire_safety", label: "Fire safety certificate" },
    { value: "health_safety", label: "Health & safety certificate" },
    { value: "insurance", label: "Property insurance" },
    { value: "director_id", label: "Director / owner ID" },
    { value: "bank_confirmation", label: "Bank confirmation letter" },
    { value: "other", label: "Other supporting document" },
  ],
  funder: [
    { value: "company_registration", label: "Company / trust registration" },
    { value: "tax_clearance", label: "Tax clearance certificate" },
    { value: "npo_pbo_certificate", label: "NPO / PBO certificate" },
    { value: "funding_mandate", label: "Funding mandate or policy" },
    { value: "board_resolution", label: "Board resolution / authority letter" },
    { value: "audited_financials", label: "Audited financial statements" },
    { value: "bank_confirmation", label: "Bank confirmation letter" },
    { value: "signatory_id", label: "Authorised signatory ID" },
    { value: "other", label: "Other supporting document" },
  ],
};

type DocRow = {
  id: string;
  doc_type: string;
  file_name: string;
  file_path: string;
  file_size: number | null;
  created_at: string;
};

function prettySize(bytes: number | null) {
  if (!bytes) return "";
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

/**
 * Supporting paperwork for the partner eligibility check. Files land in a
 * private bucket under the partner's own user-id folder.
 */
export function PartnerVerificationDocuments({
  verificationId,
  kind,
  editable,
}: {
  verificationId: string;
  kind: PartnerKind;
  editable: boolean;
}) {
  const types = DOC_TYPES[kind];
  const [docType, setDocType] = useState(types[0].value);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const docs = useQuery({
    queryKey: ["partner-verification-docs", verificationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("partner_verification_documents")
        .select("id, doc_type, file_name, file_path, file_size, created_at")
        .eq("verification_id", verificationId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as DocRow[];
    },
  });

  const upload = async (files: FileList | File[] | null) => {
    if (!files?.length) return;
    const { data: userRes } = await supabase.auth.getUser();
    const uid = userRes.user?.id;
    if (!uid) {
      toast.error("Your session expired — please sign in again.");
      return;
    }
    setBusy(true);
    for (const file of Array.from(files)) {
      if (file.size > MAX_BYTES) {
        toast.error(`${file.name} is larger than 15 MB.`);
        continue;
      }
      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${uid}/${verificationId}/${Date.now()}-${safe}`;
      const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });
      if (upErr) {
        toast.error(`${file.name}: ${upErr.message}`);
        continue;
      }
      const { error: rowErr } = await supabase.from("partner_verification_documents").insert({
        verification_id: verificationId,
        user_id: uid,
        doc_type: docType,
        file_name: file.name,
        file_path: path,
        file_size: file.size,
        mime_type: file.type || null,
      });
      if (rowErr) toast.error(rowErr.message);
    }
    setBusy(false);
    if (inputRef.current) inputRef.current.value = "";
    await docs.refetch();
    toast.success("Document(s) uploaded.");
  };

  const { preview, previewDialog } = useDocumentPreview();

  const view = (row: DocRow) => {
    preview({ kind: "storage", bucket: BUCKET, path: row.file_path });
  };

  const remove = async (row: DocRow) => {
    const { error } = await supabase.from("partner_verification_documents").delete().eq("id", row.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await supabase.storage.from(BUCKET).remove([row.file_path]);
    await docs.refetch();
    toast.success("Document removed.");
  };

  const label = (v: string) => types.find((t) => t.value === v)?.label ?? v;

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="text-base">Supporting verification documents</CardTitle>
        <CardDescription>
          Upload the paperwork that proves your organisation is registered and compliant. PDF, JPG or PNG,
          up to 15 MB each. Only you and the Grow-Link review team can open these files.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {editable ? (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div>
              <Label>Document type</Label>
              <Select value={docType} onValueChange={setDocType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {types.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <input
                ref={inputRef}
                type="file"
                multiple
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const { allowed, refused } = refuseGalleryPhotos(Array.from(e.target.files ?? []));
                  if (refused) toast.error(GALLERY_PHOTO_REFUSED);
                  e.target.value = "";
                  if (allowed.length) void upload(allowed);
                }}
              />
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
                  {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                  Upload PDF
                </Button>
                <StampedCameraButton size="default" multiple disabled={busy} context="Partner verification" onCapture={(f) => void upload(f)} />
              </div>
            </div>
          </div>
        ) : null}

        <div className="grid gap-2">
          {docs.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading documents…</p>
          ) : (docs.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No documents uploaded yet.</p>
          ) : (
            (docs.data ?? []).map((d) => (
              <div key={d.id} className="flex items-center gap-3 rounded-md border p-3">
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{d.file_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {label(d.doc_type)}
                    {d.file_size ? ` · ${prettySize(d.file_size)}` : ""} ·{" "}
                    {new Date(d.created_at).toLocaleDateString()}
                  </div>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => void view(d)}>
                  <Download className="h-4 w-4" />
                </Button>
                {editable ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => void remove(d)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                ) : null}
              </div>
            ))
          )}
        </div>
      </CardContent>
      {previewDialog}
    </Card>
  );
}
