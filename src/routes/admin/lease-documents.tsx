import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMyBuildings } from "@/lib/my-buildings";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BackButton } from "@/components/back-button";
import { useDocumentPreview } from "@/components/document-preview-dialog";
import { LeaseDocumentText } from "@/components/lease-document-text";
import { toast } from "sonner";
import { SignedLeasesReview } from "@/components/signed-lease-uploads";
import { FileText, Loader2, Plus, Trash2, Upload, Eye, Users } from "lucide-react";

export const Route = createFileRoute("/admin/lease-documents")({
  head: () => ({
    meta: [
      { title: "Lease & house rules — Grow-Link" },
      { name: "description", content: "Upload lease agreements and house rules for each residence and track student acceptance." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LeaseDocumentsAdmin,
});

type Doc = {
  id: string;
  accommodation_id: string;
  doc_type: string;
  title: string;
  version: string;
  body_markdown: string | null;
  file_path: string | null;
  file_name: string | null;
  is_active: boolean;
  effective_from: string;
  created_at: string;
};

function LeaseDocumentsAdmin() {
  const qc = useQueryClient();
  const { data: mine, isLoading: buildingsLoading } = useMyBuildings();
  const buildings = mine?.buildings ?? [];
  const [buildingId, setBuildingId] = useState<string>("");
  const activeBuilding = buildingId || buildings[0]?.id || "";

  const docsQ = useQuery({
    queryKey: ["lease-documents", activeBuilding],
    enabled: !!activeBuilding,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lease_documents")
        .select("*")
        .eq("accommodation_id", activeBuilding)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Doc[];
    },
  });

  const docIds = useMemo(() => (docsQ.data ?? []).map((d) => d.id), [docsQ.data]);

  const acceptQ = useQuery({
    queryKey: ["lease-acceptances", docIds],
    enabled: docIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lease_acceptances")
        .select("id, lease_document_id, signature_name, accepted_at")
        .in("lease_document_id", docIds)
        .order("accepted_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const acceptCount = (docId: string) => (acceptQ.data ?? []).filter((a) => a.lease_document_id === docId).length;

  const toggleActive = useMutation({
    mutationFn: async (doc: Doc) => {
      const { error } = await supabase.from("lease_documents").update({ is_active: !doc.is_active }).eq("id", doc.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Document updated");
      void qc.invalidateQueries({ queryKey: ["lease-documents"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (doc: Doc) => {
      const { error } = await supabase.from("lease_documents").delete().eq("id", doc.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Document removed");
      void qc.invalidateQueries({ queryKey: ["lease-documents"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const { preview, previewDialog } = useDocumentPreview();

  const download = (doc: Doc) => {
    if (!doc.file_path) return;
    preview({ kind: "storage", bucket: "lease-documents", path: doc.file_path, filename: doc.file_name ?? undefined });
  };

  return (
    <div className="space-y-6">
      <BackButton />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold">Lease & house rules</h1>
          <p className="text-sm text-muted-foreground">
            Publish the lease agreement and house rules for each residence. Students must accept them in their portal.
          </p>
        </div>
        <NewDocumentDialog accommodationId={activeBuilding} onSaved={() => void qc.invalidateQueries({ queryKey: ["lease-documents"] })} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Residence</CardTitle>
          <CardDescription>Documents are published per building.</CardDescription>
        </CardHeader>
        <CardContent>
          {buildingsLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : buildings.length === 0 ? (
            <p className="text-sm text-muted-foreground">No residences are linked to your account yet.</p>
          ) : (
            <Select value={activeBuilding} onValueChange={setBuildingId}>
              <SelectTrigger className="max-w-md"><SelectValue placeholder="Select a residence" /></SelectTrigger>
              <SelectContent>
                {buildings.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </CardContent>
      </Card>

      {docsQ.isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : (docsQ.data ?? []).length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">
          No lease or house rules published for this residence yet.
        </CardContent></Card>
      ) : (
        <div className="grid gap-4">
          {(docsQ.data ?? []).map((doc) => (
            <Card key={doc.id}>
              <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
                <div className="min-w-0">
                  <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                    <FileText className="h-4 w-4 shrink-0" />
                    <span className="truncate">{doc.title}</span>
                    <Badge variant="outline" className="capitalize">{doc.doc_type.replace("_", " ")}</Badge>
                    <Badge variant={doc.is_active ? "default" : "secondary"}>{doc.is_active ? "Active" : "Archived"}</Badge>
                  </CardTitle>
                  <CardDescription>
                    {doc.version} · effective {new Date(doc.effective_from).toLocaleDateString("en-ZA")} ·{" "}
                    <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" />{acceptCount(doc.id)} accepted</span>
                  </CardDescription>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {doc.body_markdown ? <PreviewDialog doc={doc} /> : null}
                  {doc.file_path ? (
                    <Button size="sm" variant="outline" onClick={() => void download(doc)}><Eye className="mr-1 h-4 w-4" />Open file</Button>
                  ) : null}
                  <Button size="sm" variant="outline" onClick={() => toggleActive.mutate(doc)} disabled={toggleActive.isPending}>
                    {doc.is_active ? "Archive" : "Activate"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => remove.mutate(doc)} disabled={remove.isPending}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              {acceptCount(doc.id) > 0 ? (
                <CardContent>
                  <div className="rounded-md border">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50 text-left"><tr>
                        <th className="p-2 font-medium">Signed by</th>
                        <th className="p-2 font-medium">Accepted at</th>
                      </tr></thead>
                      <tbody>
                        {(acceptQ.data ?? []).filter((a) => a.lease_document_id === doc.id).map((a) => (
                          <tr key={a.id} className="border-t">
                            <td className="p-2">{a.signature_name}</td>
                            <td className="p-2 text-muted-foreground">{new Date(a.accepted_at).toLocaleString("en-ZA")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              ) : null}
            </Card>
          ))}
        </div>
      )}
      {activeBuilding ? <SignedLeasesReview accommodationIds={[activeBuilding]} /> : null}
      {previewDialog}
    </div>
  );
}

function PreviewDialog({ doc }: { doc: Doc }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Eye className="mr-1 h-4 w-4" />Preview</Button>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{doc.title}</DialogTitle>
          <DialogDescription>{doc.version} — as students will see it.</DialogDescription>
        </DialogHeader>
        <LeaseDocumentText body={doc.body_markdown ?? ""} />
      </DialogContent>
    </Dialog>
  );
}

function NewDocumentDialog({ accommodationId, onSaved }: { accommodationId: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [docType, setDocType] = useState("lease");
  const [title, setTitle] = useState("");
  const [version, setVersion] = useState("v1");
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!accommodationId) return toast.error("Select a residence first");
    if (!title.trim()) return toast.error("Give the document a title");
    if (!body.trim() && !file) return toast.error("Paste the document text or upload a file");
    setSaving(true);
    try {
      let filePath: string | null = null;
      if (file) {
        const path = `${accommodationId}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
        const { error: upErr } = await supabase.storage.from("lease-documents").upload(path, file, { upsert: false });
        if (upErr) throw upErr;
        filePath = path;
      }
      const { data: userRes } = await supabase.auth.getUser();
      const { error } = await supabase.from("lease_documents").insert({
        accommodation_id: accommodationId,
        doc_type: docType,
        title: title.trim(),
        version: version.trim() || "v1",
        body_markdown: body.trim() || null,
        file_path: filePath,
        file_name: file?.name ?? null,
        created_by: userRes.user?.id ?? null,
      });
      if (error) throw error;
      toast.success("Document published — students will be asked to accept it");
      setOpen(false);
      setTitle(""); setBody(""); setFile(null); setVersion("v1");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save document");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button onClick={() => setOpen(true)} disabled={!accommodationId}><Plus className="mr-1 h-4 w-4" />Upload document</Button>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Publish lease or house rules</DialogTitle>
          <DialogDescription>Paste the text (recommended, students read it in-app) and/or attach the signed PDF.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Document type</Label>
              <Select value={docType} onValueChange={setDocType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="lease">Lease agreement</SelectItem>
                  <SelectItem value="house_rules">House rules</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ld-version">Version</Label>
              <Input id="ld-version" value={version} onChange={(e) => setVersion(e.target.value)} placeholder="v1" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ld-title">Title</Label>
            <Input id="ld-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Lease Agreement — 2026" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ld-body">Document text</Label>
            <Textarea id="ld-body" rows={10} value={body} onChange={(e) => setBody(e.target.value)}
              placeholder="# LEASE AGREEMENT&#10;&#10;## 1. Commencement…" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ld-file">Attach file (PDF / DOCX, optional)</Label>
            <Input id="ld-file" type="file" accept=".pdf,.doc,.docx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}Publish
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
