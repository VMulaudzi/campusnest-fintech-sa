import { StudentSignedLeaseUpload } from "@/components/signed-lease-uploads";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LeaseDocumentText } from "@/components/lease-document-text";
import { useDocumentPreview } from "@/components/document-preview-dialog";
import { toast } from "sonner";
import { CheckCircle2, Eye, FileText, Loader2, ShieldCheck } from "lucide-react";
import { useMyStudentIds } from "@/hooks/use-my-student-ids";

export const Route = createFileRoute("/portal/lease")({
  head: () => ({
    meta: [
      { title: "Lease & house rules — Grow-Link Student Portal" },
      { name: "description", content: "Read and accept your residence lease agreement and house rules." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StudentLease,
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
  effective_from: string;
  accommodation: { name: string } | null;
};

function StudentLease() {
  const qc = useQueryClient();
  // Scope to the signed-in person's own student record(s) — staff/provider
  // accounts can read many rows under RLS and must not see them here.
  const { studentIds, userId } = useMyStudentIds();

  const allocQ = useQuery({
    queryKey: ["portal-lease-allocations", userId, studentIds],
    enabled: !!userId && studentIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("allocations")
        .select("id, status, student_id, room:rooms(accommodation_id, accommodation:accommodations(name))")
        .in("student_id", studentIds)
        .order("lease_start", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const accIds = useMemo(() => {
    const ids = (allocQ.data ?? [])
      .map((a) => (a.room as { accommodation_id?: string } | null)?.accommodation_id)
      .filter((x): x is string => !!x);
    return Array.from(new Set(ids));
  }, [allocQ.data]);

  const docsQ = useQuery({
    queryKey: ["portal-lease-docs", accIds],
    enabled: accIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lease_documents")
        .select("id, accommodation_id, doc_type, title, version, body_markdown, file_path, file_name, effective_from, accommodation:accommodations(name)")
        .in("accommodation_id", accIds)
        .eq("is_active", true)
        .order("doc_type");
      if (error) throw error;
      return (data ?? []) as unknown as Doc[];
    },
  });

  const acksQ = useQuery({
    queryKey: ["portal-lease-acceptances", userId, studentIds],
    enabled: !!userId && studentIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lease_acceptances")
        .select("id, lease_document_id, signature_name, accepted_at, student_id")
        .in("student_id", studentIds);
      if (error) throw error;
      return data ?? [];
    },
  });

  const uploadTargets = useMemo(() => {
    const seen = new Set<string>();
    const out: { studentId: string; accommodationId: string; name: string }[] = [];
    for (const a of (allocQ.data ?? []) as unknown as { status: string; student_id: string; room: { accommodation_id: string; accommodation?: { name: string } | null } | null }[]) {
      if (!a.room?.accommodation_id || a.status === "cancelled") continue;
      const k = a.student_id + a.room.accommodation_id;
      if (seen.has(k)) continue; seen.add(k);
      out.push({ studentId: a.student_id, accommodationId: a.room.accommodation_id, name: a.room.accommodation?.name ?? "your residence" });
    }
    return out;
  }, [allocQ.data]);

  const { preview, previewDialog } = useDocumentPreview();

  const acceptedFor = (docId: string) => (acksQ.data ?? []).find((a) => a.lease_document_id === docId) ?? null;

  const openFile = (doc: Doc) => {
    if (!doc.file_path) return;
    preview({ kind: "storage", bucket: "lease-documents", path: doc.file_path, filename: doc.file_name ?? undefined });
  };

  const loading = allocQ.isLoading || docsQ.isLoading || acksQ.isLoading;
  const docs = docsQ.data ?? [];
  const outstanding = docs.filter((d) => !acceptedFor(d.id)).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl">Lease & house rules</h1>
        <p className="text-sm text-muted-foreground">
          Read the documents published by your accommodation provider and accept them. Your acceptance is recorded with the date and time.
        </p>
      </div>

      {outstanding > 0 ? (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="flex items-center gap-3 py-4 text-sm">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <span>You have <strong>{outstanding}</strong> document{outstanding === 1 ? "" : "s"} still to accept.</span>
          </CardContent>
        </Card>
      ) : null}

      {!allocQ.isLoading ? <StudentSignedLeaseUpload residences={uploadTargets} /> : null}

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : docs.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">
          No lease or house rules have been published for your residence yet.
        </CardContent></Card>
      ) : (
        <div className="grid gap-4">
          {docs.map((doc) => {
            const ack = acceptedFor(doc.id);
            return (
              <Card key={doc.id}>
                <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
                  <div className="min-w-0">
                    <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                      <FileText className="h-4 w-4 shrink-0" />
                      <span className="truncate">{doc.title}</span>
                      <Badge variant="outline" className="capitalize">{doc.doc_type.replace("_", " ")}</Badge>
                      {ack ? <Badge className="gap-1"><CheckCircle2 className="h-3 w-3" />Accepted</Badge> : <Badge variant="secondary">Action needed</Badge>}
                    </CardTitle>
                    <CardDescription>
                      {doc.accommodation?.name ?? "Residence"} · {doc.version} · effective {new Date(doc.effective_from).toLocaleDateString("en-ZA")}
                      {ack ? ` · signed as ${ack.signature_name} on ${new Date(ack.accepted_at).toLocaleString("en-ZA")}` : ""}
                    </CardDescription>
                  </div>
                  {doc.file_path ? (
                    <Button size="sm" variant="outline" onClick={() => openFile(doc)}>
                      <Eye className="mr-1 h-4 w-4" aria-hidden="true" />View
                    </Button>
                  ) : null}
                </CardHeader>
                <CardContent className="space-y-4">
                  {doc.body_markdown ? (
                    <div className="max-h-80 overflow-y-auto rounded-md border p-4">
                      <LeaseDocumentText body={doc.body_markdown} />
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">Open the attached file to read this document.</p>
                  )}
                  {!ack ? (
                    <AcceptDialog doc={doc} onAccepted={() => void qc.invalidateQueries({ queryKey: ["portal-lease-acceptances"] })} />
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      {previewDialog}
    </div>
  );
}

function AcceptDialog({ doc, onAccepted }: { doc: Doc; onAccepted: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const accept = useMutation({
    mutationFn: async () => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user?.id;
      if (!uid) throw new Error("You must be signed in");
      const { error } = await supabase.from("lease_acceptances").insert({
        lease_document_id: doc.id,
        user_id: uid,
        signature_name: name.trim(),
        user_agent: typeof navigator === "undefined" ? null : navigator.userAgent,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Accepted — a record has been kept for you and your provider");
      setOpen(false);
      onAccepted();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button onClick={() => setOpen(true)}><ShieldCheck className="mr-1 h-4 w-4" />Read & accept</Button>
      <DialogContent aria-describedby="lease-accept-desc">
        <DialogHeader>
          <DialogTitle>Accept “{doc.title}”</DialogTitle>
          <DialogDescription id="lease-accept-desc">
            Type your full name as your electronic signature. The date, time and device are recorded with your acceptance.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="sig-name">Full name</Label>
            <Input id="sig-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" />
          </div>
          <div className="flex items-start gap-2">
            <Checkbox id="sig-confirm" checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
            <Label htmlFor="sig-confirm" className="text-sm font-normal leading-snug">
              I have read, understood and agree to be bound by this document.
            </Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={() => accept.mutate()} disabled={!confirmed || name.trim().length < 3 || accept.isPending}>
            {accept.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}Accept
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
