import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ChevronRight, CircleX, FileSearch, Loader2, RefreshCw, Users } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { decideBursaryMonth, getFundedApplicants, openBursaryMonth, pushConfirmedBursariesToBatch, syncApplicationBursaries } from "@/lib/bursary-intake.functions";
import type { FundedApplicant } from "@/lib/bursary-intake.server";

export const Route = createFileRoute("/admin/bursaries")({
  head: () => ({ meta: [{ title: "Bursaries — Grow-Link Pay" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

const zar = (n: number) => `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const label = (s: string) => s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const currentMonth = () => new Date().toISOString().slice(0, 7) + "-01";
const sourceLabel = (source: string) =>
  source === "funder_rule"
    ? "Funder allowance rule"
    : source === "room_allocation"
      ? "Room allocation"
      : source === "bulk_upload"
        ? "Bulk upload spreadsheet"
        : "Student application form";
const sourceTone = (source: string) =>
  source === "funder_rule" ? "default" : source === "room_allocation" ? "outline" : "secondary";

function Status({ value }: { value?: string | null }) {
  const status = value ?? "not opened";
  return <Badge variant={status === "declined" ? "destructive" : status === "confirmed" ? "default" : "secondary"}>{label(status)}</Badge>;
}

function Page() {
  const queryClient = useQueryClient();
  const list = useServerFn(getFundedApplicants);
  const open = useServerFn(openBursaryMonth);
  const decide = useServerFn(decideBursaryMonth);
  const sync = useServerFn(syncApplicationBursaries);
  const push = useServerFn(pushConfirmedBursariesToBatch);
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [month, setMonth] = useState(currentMonth());
  const [funderId, setFunderId] = useState("all");
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [trace, setTrace] = useState<FundedApplicant | null>(null);

  const query = useQuery({
    queryKey: ["application-bursaries", year, month, funderId],
    queryFn: () => list({ data: { academicYear: Number(year), periodMonth: month, funderId: funderId === "all" ? null : funderId } }),
    retry: 2,
    retryDelay: (attempt) => 600 * (attempt + 1),
  });
  const errorMessage = query.isError
    ? ((query.error as Error)?.message ||
        (query.error as any)?.cause?.message ||
        (typeof (query.error as unknown) === "string" ? String(query.error) : "") ||
        "The funding request did not complete — the connection dropped or the sign-in session expired.")
    : "";
  const accessProblem = /access|sign in|university|funder profile|role/i.test(errorMessage);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["application-bursaries"] });
  const ids = Object.entries(selected).filter(([, checked]) => checked).map(([id]) => id);
  const mutationOptions = (success: (r: any) => string) => ({
    onSuccess: (r: any) => { toast.success(success(r)); setSelected({}); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const openMonth = useMutation({ mutationFn: (data: any) => open({ data }), ...mutationOptions((r) => `Opened ${r.opened} monthly confirmation(s).`) });
  const syncRows = useMutation({ mutationFn: (data: any) => sync({ data }), ...mutationOptions((r) => `Bursaries updated: ${r.created} created, ${r.updated} refreshed.`) });
  const decision = useMutation({ mutationFn: (data: any) => decide({ data }), ...mutationOptions(() => "Monthly funding decision saved.") });
  const pushToBatch = useMutation({
    mutationFn: (data: any) => push({ data }),
    ...mutationOptions((r: any) => `${r.accepted} confirmed allowance line(s) sent to the Pay monthly batch for ${r.batches.length} university/universities.${r.duplicates ? ` ${r.duplicates} were already on the batch.` : ""}${r.rejected ? ` ${r.rejected} could not be added.` : ""}`),
  });


  const rows = query.data?.rows ?? [];
  const residentRows = useMemo(() => rows.filter((row) => row.resident), [rows]);
  const nonResidentRows = useMemo(() => rows.filter((row) => !row.resident), [rows]);
  const toggleAll = (visible: FundedApplicant[], checked: boolean) => setSelected((old) => ({ ...old, ...Object.fromEntries(visible.map((row) => [row.applicationId, checked])) }));

  const ApplicantTable = ({ data }: { data: FundedApplicant[] }) => (
    <div className="overflow-hidden rounded-xl border">
      <Table>
        <TableHeader><TableRow>
          <TableHead className="w-10"><Checkbox aria-label="Select all" checked={data.length > 0 && data.every((r) => selected[r.applicationId])} onCheckedChange={(v) => toggleAll(data, v === true)} /></TableHead>
          <TableHead>Student</TableHead><TableHead>Funder</TableHead><TableHead>Categories</TableHead><TableHead>Monthly value</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {data.map((row) => <TableRow key={row.applicationId}>
            <TableCell><Checkbox aria-label={`Select ${row.studentName}`} checked={!!selected[row.applicationId]} onCheckedChange={(v) => setSelected((old) => ({ ...old, [row.applicationId]: v === true }))} /></TableCell>
            <TableCell><div className="font-medium">{row.studentName}</div><div className="text-xs text-muted-foreground">{row.studentNumber ?? "No student number"}{row.universityName ? ` · ${row.universityName}` : ""}</div></TableCell>
            <TableCell><div>{row.funderName ?? "Not supplied"}</div>{!row.funderMatched && <Badge variant="destructive" className="mt-1">Unmatched</Badge>}</TableCell>
            <TableCell><div className="flex max-w-xs flex-wrap gap-1">{Object.keys(row.categories).map((category) => <Badge key={category} variant="outline">{label(category)}</Badge>)}{!Object.keys(row.categories).length && <span className="text-xs text-muted-foreground">No categories</span>}</div></TableCell>
            <TableCell className="font-medium">{zar(row.categoryTotal)}</TableCell>
            <TableCell><Status value={row.confirmation?.status} /></TableCell>
            <TableCell><div className="flex justify-end gap-1">
              <Button size="sm" variant="ghost" onClick={() => setTrace(row)}><FileSearch className="mr-1 h-4 w-4" />Trace</Button>
              {row.confirmation && row.studentId && <>
                <Button size="icon" variant="ghost" aria-label={`Confirm ${row.studentName}`} onClick={() => decision.mutate({ studentId: row.studentId!, periodMonth: month, status: "confirmed" })}><CheckCircle2 className="h-4 w-4 text-emerald-600" /></Button>
                <Button size="icon" variant="ghost" aria-label={`Decline ${row.studentName}`} onClick={() => decision.mutate({ studentId: row.studentId!, periodMonth: month, status: "declined" })}><CircleX className="h-4 w-4 text-destructive" /></Button>
              </>}
            </div></TableCell>
          </TableRow>)}
          {!data.length && <TableRow><TableCell colSpan={7} className="h-32 text-center text-muted-foreground">No funded applicants are linked to your organisation for this group.</TableCell></TableRow>}
        </TableBody>
      </Table>
    </div>
  );

  return <div>
    <PageHeader title="Bursary confirmations" description="Application and bulk-upload funding records, restricted to your university or funder account." />
    <Card className="mb-4"><CardContent className="grid gap-3 pt-6 md:grid-cols-4">
      <div><Label>Academic year</Label><Input value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ""))} /></div>
      <div><Label>Funding month</Label><Input type="date" value={month} onChange={(e) => setMonth(e.target.value)} /></div>
      <div><Label>Funder</Label><Select value={funderId} onValueChange={setFunderId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All available funders</SelectItem>{(query.data?.funders ?? []).map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent></Select></div>
      <div className="flex items-end"><Button variant="outline" className="w-full" onClick={() => refresh()} disabled={query.isFetching}><RefreshCw className={`mr-2 h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />Refresh</Button></div>
    </CardContent></Card>

    {query.isError && <Alert variant="destructive" className="mb-4"><AlertTitle>Funding data could not load</AlertTitle><AlertDescription className="space-y-2"><p>{errorMessage}{accessProblem ? " Check that this account is assigned to a university or owns a funder profile." : " This was most likely a temporary connection problem — try again."}</p><Button size="sm" variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>{query.isFetching && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Try again</Button></AlertDescription></Alert>}
    <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {[['Funded applicants', query.data?.summary.total ?? 0], ['Residents', query.data?.summary.residents ?? 0], ['Non-residents', query.data?.summary.nonResidents ?? 0], ['Confirmed', query.data?.summary.confirmed ?? 0], ['Monthly value', zar(query.data?.summary.monthlyValue ?? 0)]].map(([title, value]) => <Card key={String(title)}><CardContent className="pt-5"><p className="text-xs text-muted-foreground">{title}</p><p className="mt-1 text-2xl font-semibold">{value}</p></CardContent></Card>)}
    </div>

    <Card><CardHeader className="gap-3 md:flex-row md:items-center md:justify-between"><div><CardTitle className="flex items-center gap-2"><Users className="h-5 w-5" />Monthly funding register</CardTitle><p className="mt-1 text-sm text-muted-foreground">Select applicants, create or update bursary records, then open the month before confirming each student.</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!ids.length || syncRows.isPending} onClick={() => syncRows.mutate({ academicYear: Number(year), applicationIds: ids })}>{syncRows.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create / update bursaries</Button><Button variant="outline" disabled={pushToBatch.isPending || (query.data?.summary.confirmed ?? 0) === 0} onClick={() => pushToBatch.mutate({ academicYear: Number(year), periodMonth: month, funderId: funderId === "all" ? null : funderId })}>{pushToBatch.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send confirmed to Pay batch</Button><Button disabled={!ids.length || openMonth.isPending} onClick={() => openMonth.mutate({ academicYear: Number(year), periodMonth: month, applicationIds: ids })}>{openMonth.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Open selected month <ChevronRight className="ml-1 h-4 w-4" /></Button></div></CardHeader>
      <CardContent>{query.isLoading ? <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div> : <Tabs defaultValue="residents"><TabsList><TabsTrigger value="residents">Residents ({residentRows.length})</TabsTrigger><TabsTrigger value="non-residents">Non-residents ({nonResidentRows.length})</TabsTrigger></TabsList><TabsContent value="residents"><ApplicantTable data={residentRows} /></TabsContent><TabsContent value="non-residents"><ApplicantTable data={nonResidentRows} /></TabsContent></Tabs>}</CardContent>
    </Card>

    <Dialog open={!!trace} onOpenChange={(open) => !open && setTrace(null)}><DialogContent className="max-w-xl"><DialogHeader><DialogTitle>Funding data trace</DialogTitle><DialogDescription>{trace?.studentName} · {month.slice(0, 7)}</DialogDescription></DialogHeader>{trace && <div className="space-y-4"><div className="rounded-lg border p-4 text-sm"><div className="flex justify-between"><span>Monthly confirmation</span><Status value={trace.confirmation?.status} /></div><div className="mt-2 flex justify-between"><span>Application status</span><span className="font-medium">{label(trace.applicationStatus)}</span></div><div className="mt-2 flex justify-between"><span>Record captured via</span><span className="font-medium">{trace.fundingSource === "bulk_upload" ? "Bulk upload spreadsheet" : "Student application form"}</span></div><div className="mt-2 flex justify-between"><span>Funder match</span><span className="font-medium">{trace.funderMatched ? trace.funderName : "No matching Grow-Link funder"}</span></div></div><div className="space-y-2">{Object.entries(trace.categories).map(([category, amount]) => <div key={category} className="flex items-start justify-between gap-3 rounded-lg bg-muted/50 p-3"><div className="space-y-1"><p className="font-medium">{label(category)}</p><Badge variant={sourceTone(trace.categorySources[category]) as never}>{sourceLabel(trace.categorySources[category])}</Badge><p className="text-xs text-muted-foreground">{trace.categoryDetails?.[category] ?? "Source of this amount is not recorded."}</p></div><span className="font-semibold">{zar(amount)}</span></div>)}{!Object.keys(trace.categories).length && <p className="text-sm text-muted-foreground">No category amounts were supplied by the application, upload or funder rules.</p>}</div></div>}</DialogContent></Dialog>
  </div>;
}
