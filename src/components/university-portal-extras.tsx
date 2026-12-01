import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Eye, Loader2, Trash2, Upload } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDocumentPreview } from "@/components/document-preview-dialog";
import { SignedLeasesReview } from "@/components/signed-lease-uploads";
import { UniversityLeaseSigning } from "@/components/university-lease-signing";
import { useSignedPhotos } from "@/lib/accommodation-photos";
import { ResidenceThumb } from "@/components/residence-thumb";
import { OwnershipBadge } from "@/components/ownership-badge";
import { filterByOwnership, type OwnershipFilter } from "@/lib/accommodation-ownership";

type AccRow = {
  accommodation_id: string; name: string; address: string | null; campus_name: string | null;
  photos: string[]; description: string | null; accreditation_status: string | null;
  beds: number; occupied: number; vacant: number; open_issues: number; issues_this_week: number; overdue_30: number;
  ownership: string | null; owner_university_id: string | null; landlord_name: string | null;
};

const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-ZA") : "—");

export function useUniversityAccommodations(universityId: string) {
  return useQuery({
    queryKey: ["up-acc-overview", universityId],
    enabled: !!universityId,
    queryFn: async (): Promise<AccRow[]> => {
      const { data, error } = await supabase.rpc("university_accommodation_overview" as never, { _university_id: universityId } as never);
      if (error) throw error;
      return (data ?? []) as unknown as AccRow[];
    },
  });
}

/** Occupancy, vacancy and maintenance flags per residence — used on the dashboard. */
export function OccupancyMaintenanceCard({ universityId }: { universityId: string }) {
  const q = useUniversityAccommodations(universityId);
  const rows = q.data ?? [];
  const beds = rows.reduce((s, r) => s + r.beds, 0);
  const occ = rows.reduce((s, r) => s + r.occupied, 0);
  const overdue = rows.filter((r) => r.overdue_30 > 0).length;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Occupancy, vacancy & maintenance</CardTitle>
        <CardDescription>
          {beds} beds · {occ} occupied · {Math.max(beds - occ, 0)} vacant
          {beds ? ` (${Math.round((occ / beds) * 100)}% full)` : ""} · {overdue} residence(s) with issues open over 30 days
        </CardDescription>
      </CardHeader>
      <CardContent>
        {q.isLoading ? <Skeleton className="h-24 w-full" /> : q.error ? (
          <p className="text-sm text-destructive">{(q.error as Error).message}</p>
        ) : rows.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">No residences linked to this institution yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Residence</TableHead>
                <TableHead className="text-right">Beds</TableHead>
                <TableHead className="text-right">Occupied</TableHead>
                <TableHead className="text-right">Vacant</TableHead>
                <TableHead className="text-right">Issues this week</TableHead>
                <TableHead className="text-right">Open issues</TableHead>
                <TableHead>Flag</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.accommodation_id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-3">
                        <ResidenceThumb photos={r.photos} accommodationId={r.accommodation_id} name={r.name} />
                        <span>{r.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">{r.beds}</TableCell>
                    <TableCell className="text-right">{r.occupied}</TableCell>
                    <TableCell className="text-right">{r.vacant}</TableCell>
                    <TableCell className="text-right">{r.issues_this_week}</TableCell>
                    <TableCell className="text-right">{r.open_issues}</TableCell>
                    <TableCell>
                      {r.overdue_30 > 0 ? (
                        <Badge variant="destructive"><AlertTriangle className="mr-1 h-3 w-3" />{r.overdue_30} over 30 days</Badge>
                      ) : <span className="text-xs text-muted-foreground">—</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Residences with photos and description. */
export function AccommodationGallery({ universityId, ownershipFilter = "all" }: { universityId: string; ownershipFilter?: OwnershipFilter }) {
  const q = useUniversityAccommodations(universityId);
  if (q.isLoading) return <Skeleton className="h-40 w-full" />;
  const rank = (s: string | null) => (s === "accredited" ? 0 : s === "pending" ? 1 : 2);
  const rows = [...filterByOwnership(q.data ?? [], ownershipFilter)].sort((a, b) => rank(a.accreditation_status) - rank(b.accreditation_status) || a.name.localeCompare(b.name));
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">No residences linked to this institution yet.</p>;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {rows.map((r) => (
        <Card key={r.accommodation_id} className="overflow-hidden">
          <ResidencePhotos paths={r.photos} accommodationId={r.accommodation_id} name={r.name} />
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{r.name}</CardTitle>
            <CardDescription>{[r.campus_name, r.address].filter(Boolean).join(" · ") || "—"}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {r.description ? <p className="line-clamp-4 text-muted-foreground">{r.description}</p> : null}
            <div className="flex flex-wrap gap-2">
              <OwnershipBadge ownership={r.ownership} />
              <Badge variant="secondary">{r.occupied}/{r.beds} occupied</Badge>
              <Badge variant="secondary">{r.vacant} vacant</Badge>
              <Badge variant="secondary" className="capitalize">{(r.accreditation_status ?? "—").replaceAll("_", " ")}</Badge>
              {r.overdue_30 > 0 ? <Badge variant="destructive">{r.overdue_30} issue(s) over 30 days</Badge> : null}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function ResidencePhotos({ paths, accommodationId, name }: { paths: string[]; accommodationId: string; name: string }) {
  const signed = useSignedPhotos(paths, accommodationId);
  const urls = paths.map((p) => (p.startsWith("http") ? p : signed.data?.[p])).filter(Boolean) as string[];
  if (urls.length === 0) {
    return <div className="flex h-32 items-center justify-center bg-muted text-xs text-muted-foreground">{paths.length && signed.isLoading ? "Loading photos…" : "No photos uploaded yet"}</div>;
  }
  return (
    <div className="flex snap-x gap-1 overflow-x-auto">
      {urls.map((u) => <img key={u} src={u} alt={name} loading="lazy" className="h-44 w-full min-w-[80%] snap-start object-cover" />)}
    </div>
  );
}

type OppApp = { id: string; student_name: string; opportunity_title: string; opportunity_type: string; provider_org: string | null; closes_at: string | null; status: string; applied_at: string };
type Opp = { id: string; title: string; type: string; provider_org: string | null; closes_at: string | null; location: string | null };

export function OpportunitiesTab({ universityId }: { universityId: string }) {
  const opps = useQuery({
    queryKey: ["up-opps"],
    queryFn: async (): Promise<Opp[]> => {
      const { data, error } = await supabase.from("opportunities")
        .select("id, title, type, provider_org, closes_at, location").eq("is_active", true).order("closes_at", { ascending: true }).limit(200);
      if (error) throw error;
      return (data ?? []) as Opp[];
    },
  });
  const apps = useQuery({
    queryKey: ["up-opp-apps", universityId],
    enabled: !!universityId,
    queryFn: async (): Promise<OppApp[]> => {
      const { data, error } = await supabase.rpc("university_opportunity_applications" as never, { _university_id: universityId } as never);
      if (error) throw error;
      return (data ?? []) as unknown as OppApp[];
    },
  });
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Your students' applications</CardTitle>
          <CardDescription>Opportunities students at this institution are interested in or have applied for.</CardDescription>
        </CardHeader>
        <CardContent>
          {apps.isLoading ? <Skeleton className="h-20 w-full" /> : (apps.data ?? []).length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No student applications yet.</p>
          ) : (
            <div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Opportunity</TableHead><TableHead>Type</TableHead><TableHead>Closes</TableHead><TableHead>Stage</TableHead></TableRow></TableHeader>
              <TableBody>{(apps.data ?? []).map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-medium">{a.student_name}</TableCell>
                  <TableCell>{a.opportunity_title}{a.provider_org ? <span className="text-xs text-muted-foreground"> · {a.provider_org}</span> : null}</TableCell>
                  <TableCell className="capitalize">{a.opportunity_type.replaceAll("_", " ")}</TableCell>
                  <TableCell>{fmt(a.closes_at)}</TableCell>
                  <TableCell><Badge variant="secondary" className="capitalize">{a.status}</Badge></TableCell>
                </TableRow>))}
              </TableBody></Table></div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Open opportunities ({opps.data?.length ?? 0})</CardTitle>
          <CardDescription>Bursaries, internships, jobs and programmes currently live on Grow-Link.</CardDescription>
        </CardHeader>
        <CardContent>
          {opps.isLoading ? <Skeleton className="h-20 w-full" /> : (opps.data ?? []).length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No open opportunities right now.</p>
          ) : (
            <div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Title</TableHead><TableHead>Type</TableHead><TableHead>Offered by</TableHead><TableHead>Location</TableHead><TableHead>Closes</TableHead></TableRow></TableHeader>
              <TableBody>{(opps.data ?? []).map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-medium">{o.title}</TableCell>
                  <TableCell className="capitalize">{o.type.replaceAll("_", " ")}</TableCell>
                  <TableCell>{o.provider_org ?? "—"}</TableCell>
                  <TableCell>{o.location ?? "—"}</TableCell>
                  <TableCell>{fmt(o.closes_at)}</TableCell>
                </TableRow>))}
              </TableBody></Table></div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

type Acceptance = { id: string; residence: string; document_title: string; doc_type: string; version: string; signature_name: string; accepted_at: string };
type Agreement = { id: string; agreement_type: string; title: string; file_path: string; file_name: string | null; accommodation_id: string | null; funder_id: string | null; created_at: string };

export function LeasesTab({ universityId }: { universityId: string }) {
  const qc = useQueryClient();
  const accs = useUniversityAccommodations(universityId);
  const { preview, previewDialog } = useDocumentPreview();

  const signed = useQuery({
    queryKey: ["up-lease-acceptances", universityId],
    enabled: !!universityId,
    queryFn: async (): Promise<Acceptance[]> => {
      const { data, error } = await supabase.rpc("university_lease_acceptances" as never, { _university_id: universityId } as never);
      if (error) throw error;
      return (data ?? []) as unknown as Acceptance[];
    },
  });
  const funders = useQuery({
    queryKey: ["up-funders"],
    queryFn: async () => {
      const { data } = await supabase.from("funders").select("id, name").order("name");
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  const agreements = useQuery({
    queryKey: ["up-agreements", universityId],
    enabled: !!universityId,
    queryFn: async (): Promise<Agreement[]> => {
      const { data, error } = await supabase.from("university_agreements" as never)
        .select("id, agreement_type, title, file_path, file_name, accommodation_id, funder_id, created_at")
        .eq("university_id", universityId).order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Agreement[];
    },
  });

  const [type, setType] = useState("university_provider");
  const [title, setTitle] = useState("");
  const [accId, setAccId] = useState("");
  const [funderName, setFunderName] = useState("");
  const [funderId, setFunderId] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose a file to upload.");
      if (!accId) throw new Error("Choose the residence / provider.");
      const path = `${universityId}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, "_")}`;
      const { error: upErr } = await supabase.storage.from("university-agreements").upload(path, file);
      if (upErr) throw upErr;
      const { data: u } = await supabase.auth.getUser();
      const accName = accs.data?.find((a) => a.accommodation_id === accId)?.name ?? "";
      const defaultTitle = type === "funder_provider"
        ? `Funder–provider lease${funderName ? ` · ${funderName}` : ""} · ${accName}`
        : `University–provider lease · ${accName}`;
      const { error } = await supabase.from("university_agreements" as never).insert({
        university_id: universityId, accommodation_id: accId, funder_id: type === "funder_provider" && funderId ? funderId : null,
        agreement_type: type, title: title.trim() || defaultTitle, file_path: path, file_name: file.name, uploaded_by: u.user?.id ?? null,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Agreement uploaded.");
      setTitle(""); setFile(null); setFunderName(""); setFunderId("");
      void qc.invalidateQueries({ queryKey: ["up-agreements", universityId] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Upload failed."),
  });

  const remove = useMutation({
    mutationFn: async (a: Agreement) => {
      await supabase.storage.from("university-agreements").remove([a.file_path]);
      const { error } = await supabase.from("university_agreements" as never).delete().eq("id", a.id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["up-agreements", universityId] }),
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not remove."),
  });

  const accName = (id: string | null) => accs.data?.find((a) => a.accommodation_id === id)?.name ?? "—";
  const funderLabel = (id: string | null) => funders.data?.find((f) => f.id === id)?.name ?? "—";

  return (
    <div className="space-y-4">
      <UniversityLeaseSigning universityId={universityId} residences={(accs.data ?? []).map((a) => ({ accommodation_id: a.accommodation_id, name: a.name }))} />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Provider–student leases accepted by students</CardTitle>
          <CardDescription>The lease is between the provider and the student; these are the students who accepted it at residences linked to this institution.</CardDescription>
        </CardHeader>
        <CardContent>
          {signed.isLoading ? <Skeleton className="h-20 w-full" /> : (signed.data ?? []).length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No signed leases yet.</p>
          ) : (
            <div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>Signed by</TableHead><TableHead>Residence</TableHead><TableHead>Document</TableHead><TableHead>Accepted</TableHead></TableRow></TableHeader>
              <TableBody>{(signed.data ?? []).map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">{s.signature_name}</TableCell>
                  <TableCell>{s.residence}</TableCell>
                  <TableCell>{s.document_title} <span className="text-xs text-muted-foreground">({s.doc_type.replace("_", " ")}, {s.version})</span></TableCell>
                  <TableCell>{new Date(s.accepted_at).toLocaleString("en-ZA")}</TableCell>
                </TableRow>))}
              </TableBody></Table></div>
          )}
        </CardContent>
      </Card>

      <SignedLeasesReview accommodationIds={(accs.data ?? []).map((a) => a.accommodation_id)} title="Provider–student leases uploaded by students" />

      {previewDialog}
    </div>
  );
}
