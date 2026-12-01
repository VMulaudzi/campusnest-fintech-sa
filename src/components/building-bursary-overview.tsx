import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Banknote, Download, Loader2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { saveBlob } from "@/lib/download";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Row = {
  accommodation_id: string;
  accommodation_name: string | null;
  student_id: string;
  student_name: string | null;
  room_label: string | null;
  funder_name: string | null;
  academic_year: number | null;
  bursary_status: string | null;
  bursary_accommodation_amount: number | null;
  disbursed_paid: number | null;
  disbursed_pending: number | null;
  invoiced: number | null;
  received: number | null;
};

const money = (n: number | null | undefined) =>
  `R${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2 })}`;

function payoutState(row: Row) {
  const funded = Number(row.bursary_accommodation_amount ?? 0);
  const paid = Number(row.disbursed_paid ?? 0);
  const pending = Number(row.disbursed_pending ?? 0);
  if (!row.bursary_status) return { label: "No bursary", variant: "outline" as const };
  if (funded > 0 && paid >= funded) return { label: "Fully disbursed", variant: "default" as const };
  if (paid > 0) return { label: "Part disbursed", variant: "secondary" as const };
  if (pending > 0) return { label: "Payout pending", variant: "secondary" as const };
  return { label: "Awaiting payout", variant: "outline" as const };
}

export function BuildingBursaryOverview({ accIds }: { accIds: string[] }) {
  const [q, setQ] = useState("");

  const overviewQ = useQuery({
    enabled: accIds.length > 0,
    queryKey: ["provider-dashboard", "bursary-overview", accIds],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("provider_bursary_overview");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const rows = useMemo(() => {
    const set = new Set(accIds);
    const needle = q.trim().toLowerCase();
    return (overviewQ.data ?? [])
      .filter((r) => set.has(r.accommodation_id))
      .filter((r) =>
        !needle ||
        [r.student_name, r.funder_name, r.room_label, r.accommodation_name, r.bursary_status]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(needle)),
      );
  }, [overviewQ.data, accIds, q]);

  const perBuilding = useMemo(() => {
    const map = new Map<string, { name: string; funded: number; paid: number; pending: number; received: number; invoiced: number; students: number; bursaryStudents: number }>();
    for (const r of rows) {
      const key = r.accommodation_id;
      const cur = map.get(key) ?? {
        name: r.accommodation_name ?? "Building",
        funded: 0, paid: 0, pending: 0, received: 0, invoiced: 0, students: 0, bursaryStudents: 0,
      };
      cur.funded += Number(r.bursary_accommodation_amount ?? 0);
      cur.paid += Number(r.disbursed_paid ?? 0);
      cur.pending += Number(r.disbursed_pending ?? 0);
      cur.received += Number(r.received ?? 0);
      cur.invoiced += Number(r.invoiced ?? 0);
      cur.students += 1;
      if (r.bursary_status) cur.bursaryStudents += 1;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);

  const exportCsv = () => {
    const head = ["Building", "Student", "Room", "Funder", "Year", "Bursary status", "Accommodation funding", "Disbursed (paid)", "Disbursed (pending)", "Rent invoiced", "Rent received", "Payout status"];
    const body = rows.map((r) => [
      r.accommodation_name ?? "",
      r.student_name ?? "",
      r.room_label ?? "",
      r.funder_name ?? "",
      r.academic_year ?? "",
      r.bursary_status ?? "",
      Number(r.bursary_accommodation_amount ?? 0),
      Number(r.disbursed_paid ?? 0),
      Number(r.disbursed_pending ?? 0),
      Number(r.invoiced ?? 0),
      Number(r.received ?? 0),
      payoutState(r).label,
    ]);
    const csv = [head, ...body]
      .map((line) => line.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(","))
      .join("\n");
    saveBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `bursary-payouts-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Banknote className="h-4 w-4 text-primary" />
            <div>
              <CardTitle className="text-base">Bursaries &amp; payouts</CardTitle>
              <CardDescription>Funding received and disbursement status for residents in your buildings.</CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student, funder, room…" className="w-56" />
            <Button variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
              <Download className="mr-1 h-4 w-4" />CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {overviewQ.isLoading ? (
            <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : overviewQ.isError ? (
            <p className="text-sm text-destructive">Could not load bursary data. Please refresh and try again.</p>
          ) : perBuilding.length === 0 ? (
            <p className="text-sm text-muted-foreground">No funded residents found for your buildings yet.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {perBuilding.map((b) => (
                <div key={b.name} className="rounded-lg border p-4">
                  <div className="font-medium">{b.name}</div>
                  <div className="text-xs text-muted-foreground">{b.bursaryStudents} of {b.students} residents on bursary</div>
                  <dl className="mt-3 space-y-1 text-sm">
                    <div className="flex justify-between"><dt className="text-muted-foreground">Accommodation funding</dt><dd className="font-medium">{money(b.funded)}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted-foreground">Disbursed (paid)</dt><dd className="font-medium text-success-ink">{money(b.paid)}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted-foreground">Pending payout</dt><dd className="font-medium">{money(b.pending)}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted-foreground">Rent received</dt><dd className="font-medium">{money(b.received)}</dd></div>
                    <div className="flex justify-between"><dt className="text-muted-foreground">Rent outstanding</dt><dd className="font-medium">{money(Math.max(0, b.invoiced - b.received))}</dd></div>
                  </dl>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Resident funding detail</CardTitle>
          <CardDescription>Per-student bursary funding, payouts and rent position.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead><TableHead>Building</TableHead><TableHead>Room</TableHead>
                <TableHead>Funder</TableHead><TableHead>Funding</TableHead><TableHead>Paid out</TableHead>
                <TableHead>Pending</TableHead><TableHead>Rent received</TableHead><TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground">Nothing to show yet.</TableCell></TableRow>
              ) : rows.map((r) => {
                const s = payoutState(r);
                return (
                  <TableRow key={`${r.accommodation_id}-${r.student_id}`}>
                    <TableCell className="font-medium">{r.student_name || "—"}</TableCell>
                    <TableCell>{r.accommodation_name ?? "—"}</TableCell>
                    <TableCell>{r.room_label ?? "—"}</TableCell>
                    <TableCell>{r.funder_name ?? "—"}</TableCell>
                    <TableCell>{money(r.bursary_accommodation_amount)}</TableCell>
                    <TableCell>{money(r.disbursed_paid)}</TableCell>
                    <TableCell>{money(r.disbursed_pending)}</TableCell>
                    <TableCell>{money(r.received)}</TableCell>
                    <TableCell><Badge variant={s.variant}>{s.label}</Badge></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
