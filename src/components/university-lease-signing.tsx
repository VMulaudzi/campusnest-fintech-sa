import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, Loader2, PenLine, Trash2, Upload } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDocumentPreview } from "@/components/document-preview-dialog";
import { SignaturePad } from "@/components/signature-pad";

const BUCKET = "university-agreements";

export type SignAgreement = {
  id: string; university_id: string; accommodation_id: string | null; title: string;
  file_path: string; file_name: string | null; status: string; created_at: string;
  provider_signature_name: string | null; provider_signature: string | null; provider_signed_at: string | null;
  university_signature_name: string | null; university_signature: string | null; university_signed_at: string | null;
  accommodation?: { name: string } | null; university?: { name: string } | null;
};

const COLS = "id, university_id, accommodation_id, title, file_path, file_name, status, created_at, provider_signature_name, provider_signature, provider_signed_at, university_signature_name, university_signature, university_signed_at, accommodation:accommodations(name), university:universities(name)";

const statusMeta: Record<string, { label: string; variant: "default" | "secondary" | "outline" }> = {
  awaiting_provider: { label: "Waiting for provider", variant: "outline" },
  awaiting_university: { label: "Waiting for university", variant: "secondary" },
  fully_signed: { label: "Fully signed", variant: "default" },
};
const dt = (d: string | null) => (d ? new Date(d).toLocaleString("en-ZA") : "—");

function StatusBadge({ s }: { s: string }) {
  const m = statusMeta[s] ?? { label: s, variant: "outline" as const };
  return <Badge variant={m.variant}>{m.label}</Badge>;
}

function SignDialog({ open, onOpenChange, title, who, onSign, busy }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; who: string;
  onSign: (name: string, sig: string) => void; busy: boolean;
}) {
  const [name, setName] = useState("");
  const [sig, setSig] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{who === "provider" ? "Sign lease" : "Countersign lease"}</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="sig-name">Full name</Label>
            <Input id="sig-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name of person signing" />
          </div>
          <SignaturePad label="Signature" value={sig} onChange={setSig} />
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={agree} onCheckedChange={(v) => setAgree(v === true)} />
            <span>I have read the lease and I am authorised to sign it on behalf of {who === "provider" ? "the provider" : "the university"}.</span>
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={busy || !name.trim() || !sig || !agree} onClick={() => sig && onSign(name, sig)}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PenLine className="mr-2 h-4 w-4" />}Sign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Signatures({ a }: { a: SignAgreement }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {[
        { l: "Provider", n: a.provider_signature_name, s: a.provider_signature, d: a.provider_signed_at },
        { l: "University", n: a.university_signature_name, s: a.university_signature, d: a.university_signed_at },
      ].map((x) => (
        <div key={x.l} className="rounded-md border p-2 text-xs">
          <div className="font-medium">{x.l}</div>
          {x.s ? (
            <>
              <img src={x.s} alt={`${x.l} signature`} className="h-12 w-full object-contain" />
              <div className="text-muted-foreground">{x.n} · {dt(x.d)}</div>
            </>
          ) : <div className="text-muted-foreground">Not signed yet</div>}
        </div>
      ))}
    </div>
  );
}

/** University side: upload one lease to many providers at once, track signing and countersign. */
export function UniversityLeaseSigning({ universityId, residences }: {
  universityId: string; residences: { accommodation_id: string; name: string }[];
}) {
  const qc = useQueryClient();
  const { preview, previewDialog } = useDocumentPreview();
  const [selected, setSelected] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [signing, setSigning] = useState<SignAgreement | null>(null);

  const list = useQuery({
    queryKey: ["up-agreements", universityId],
    enabled: !!universityId,
    queryFn: async (): Promise<SignAgreement[]> => {
      const { data, error } = await supabase.from("university_agreements" as never).select(COLS)
        .eq("university_id", universityId).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as SignAgreement[];
    },
  });

  const allSelected = residences.length > 0 && selected.length === residences.length;

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose the lease file.");
      if (!selected.length) throw new Error("Choose at least one provider / residence.");
      const path = `${universityId}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
      const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file);
      if (upErr) throw upErr;
      const { data: u } = await supabase.auth.getUser();
      const batch = crypto.randomUUID();
      const rows = selected.map((accId) => ({
        university_id: universityId, accommodation_id: accId, agreement_type: "university_provider",
        title: `${title.trim() || "University–provider lease"} · ${residences.find((r) => r.accommodation_id === accId)?.name ?? ""}`,
        file_path: path, file_name: file.name, uploaded_by: u.user?.id ?? null, batch_id: batch, status: "awaiting_provider",
      }));
      const { error } = await supabase.from("university_agreements" as never).insert(rows as never);
      if (error) throw error;
      return rows.length;
    },
    onSuccess: (n) => {
      toast.success(`Lease sent to ${n} provider${n === 1 ? "" : "s"} for signing.`);
      setFile(null); setTitle(""); setSelected([]);
      void qc.invalidateQueries({ queryKey: ["up-agreements", universityId] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Upload failed."),
  });

  const countersign = useMutation({
    mutationFn: async ({ id, name, sig }: { id: string; name: string; sig: string }) => {
      const { error } = await supabase.rpc("university_countersign_agreement" as never, { _id: id, _name: name, _signature: sig } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Lease countersigned — it is now fully signed.");
      setSigning(null);
      void qc.invalidateQueries({ queryKey: ["up-agreements", universityId] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not countersign."),
  });

  const remove = useMutation({
    mutationFn: async (a: SignAgreement) => {
      const { error } = await supabase.from("university_agreements" as never).delete().eq("id", a.id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["up-agreements", universityId] }),
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not remove."),
  });

  const rows = list.data ?? [];
  const counts = {
    p: rows.filter((r) => r.status === "awaiting_provider").length,
    u: rows.filter((r) => r.status === "awaiting_university").length,
    f: rows.filter((r) => r.status === "fully_signed").length,
  };

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Send a lease to providers</CardTitle>
          <CardDescription>Upload one university–provider lease and send it to every chosen provider at once. Each provider signs digitally, then the university countersigns.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>Providers / residences</Label>
              <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(allSelected ? [] : residences.map((r) => r.accommodation_id))}>
                {allSelected ? "Clear all" : "Select all"}
              </Button>
            </div>
            <div className="grid max-h-48 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
              {residences.length === 0 ? <p className="text-sm text-muted-foreground">No residences linked yet.</p> : residences.map((r) => (
                <label key={r.accommodation_id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={selected.includes(r.accommodation_id)}
                    onCheckedChange={(v) => setSelected((s) => v === true ? [...s, r.accommodation_id] : s.filter((x) => x !== r.accommodation_id))} />
                  {r.name}
                </label>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="ul-title">Title</Label>
              <Input id="ul-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="2027 lease agreement" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ul-file">Lease file (PDF / Word)</Label>
              <Input id="ul-file" type="file" accept=".pdf,.doc,.docx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
            <Button onClick={() => upload.mutate()} disabled={upload.isPending}>
              {upload.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              Send to {selected.length || ""} provider{selected.length === 1 ? "" : "s"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">University–provider leases</CardTitle>
          <CardDescription>{counts.p} waiting for provider · {counts.u} waiting for your countersignature · {counts.f} fully signed</CardDescription>
        </CardHeader>
        <CardContent>
          {list.isLoading ? <Skeleton className="h-16 w-full" /> : rows.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No leases sent yet.</p>
          ) : (
            <div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Lease</TableHead><TableHead>Residence</TableHead><TableHead>Status</TableHead><TableHead>Provider signed</TableHead><TableHead>University signed</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>{rows.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-medium">{a.title}</TableCell>
                  <TableCell>{a.accommodation?.name ?? "—"}</TableCell>
                  <TableCell><StatusBadge s={a.status} /></TableCell>
                  <TableCell className="text-xs">{a.provider_signed_at ? `${a.provider_signature_name} · ${dt(a.provider_signed_at)}` : "—"}</TableCell>
                  <TableCell className="text-xs">{a.university_signed_at ? `${a.university_signature_name} · ${dt(a.university_signed_at)}` : "—"}</TableCell>
                  <TableCell className="space-x-1 whitespace-nowrap text-right">
                    <Button size="sm" variant="outline" onClick={() => preview({ kind: "storage", bucket: BUCKET, path: a.file_path, filename: a.file_name ?? undefined })}>
                      <Eye className="mr-1 h-4 w-4" />Open
                    </Button>
                    {a.status === "awaiting_university" ? (
                      <Button size="sm" onClick={() => setSigning(a)}><PenLine className="mr-1 h-4 w-4" />Countersign</Button>
                    ) : null}
                    {a.status === "fully_signed" ? (
                      <Button size="sm" variant="ghost" onClick={() => setSigning(a)}>Signatures</Button>
                    ) : null}
                    {!a.provider_signed_at ? (
                      <Button size="sm" variant="ghost" aria-label="Remove" onClick={() => remove.mutate(a)}><Trash2 className="h-4 w-4" /></Button>
                    ) : null}
                  </TableCell>
                </TableRow>))}
              </TableBody></Table></div>
          )}
        </CardContent>
      </Card>

      {signing && signing.status === "awaiting_university" ? (
        <SignDialog open onOpenChange={(o) => !o && setSigning(null)} who="university"
          title={`${signing.title} — signed by provider ${signing.provider_signature_name ?? ""}`}
          busy={countersign.isPending} onSign={(name, sig) => countersign.mutate({ id: signing.id, name, sig })} />
      ) : null}
      {signing && signing.status === "fully_signed" ? (
        <Dialog open onOpenChange={(o) => !o && setSigning(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>Signatures</DialogTitle><DialogDescription>{signing.title}</DialogDescription></DialogHeader>
            <Signatures a={signing} />
          </DialogContent>
        </Dialog>
      ) : null}
      {previewDialog}
    </>
  );
}

/** Provider side: leases sent by universities, to read and sign digitally. */
export function ProviderLeasesToSign({ accIds }: { accIds: string[] }) {
  const qc = useQueryClient();
  const { preview, previewDialog } = useDocumentPreview();
  const [signing, setSigning] = useState<SignAgreement | null>(null);

  const list = useQuery({
    queryKey: ["provider-university-leases", accIds],
    enabled: accIds.length > 0,
    queryFn: async (): Promise<SignAgreement[]> => {
      const { data, error } = await supabase.from("university_agreements" as never).select(COLS)
        .in("accommodation_id", accIds).eq("agreement_type", "university_provider").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as SignAgreement[];
    },
  });

  const sign = useMutation({
    mutationFn: async ({ id, name, sig }: { id: string; name: string; sig: string }) => {
      const { error } = await supabase.rpc("provider_sign_university_agreement" as never, { _id: id, _name: name, _signature: sig } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Lease signed — the university will now countersign.");
      setSigning(null);
      void qc.invalidateQueries({ queryKey: ["provider-university-leases"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not sign."),
  });

  if (!accIds.length) return null;
  const rows = list.data ?? [];

  return (
    <Card className="mb-6">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><PenLine className="h-4 w-4 text-primary" /> Leases from universities</CardTitle>
        <CardDescription>Read and sign the lease each university sent for your residences. The university countersigns after you.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {list.isLoading ? <Skeleton className="h-12 w-full" /> : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No leases waiting.</p>
        ) : rows.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{a.title}</span>
                <StatusBadge s={a.status} />
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {a.university?.name ?? "University"} · sent {dt(a.created_at)}
                {a.provider_signed_at ? ` · you signed ${dt(a.provider_signed_at)}` : ""}
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => preview({ kind: "storage", bucket: BUCKET, path: a.file_path, filename: a.file_name ?? undefined })}>
                <Eye className="mr-1 h-4 w-4" />Read
              </Button>
              {a.status === "awaiting_provider" ? (
                <Button size="sm" onClick={() => setSigning(a)}><PenLine className="mr-1 h-4 w-4" />Sign</Button>
              ) : null}
            </div>
          </div>
        ))}
      </CardContent>
      {signing ? (
        <SignDialog open onOpenChange={(o) => !o && setSigning(null)} who="provider" title={signing.title}
          busy={sign.isPending} onSign={(name, sig) => sign.mutate({ id: signing.id, name, sig })} />
      ) : null}
      {previewDialog}
    </Card>
  );
}
