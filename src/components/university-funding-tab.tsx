import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";

const rand = (n: unknown) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { maximumFractionDigits: 2 })}`;

type Overview = {
  by_year: {
    academic_year: number;
    students: number;
    amount: number;
    from_university: number;
    from_funders: number;
  }[];
  gap: {
    pending: number;
    approved: number;
    rejected: number;
    requested: number;
    approved_amount: number;
  };
};
type GapRow = {
  id: string;
  student_name: string;
  residence: string | null;
  nsfas_award: number | null;
  landlord_rate: number | null;
  monthly_shortfall: number | null;
  months_needed: number | null;
  total_requested: number | null;
  reason: string | null;
  status: string;
  reviewer_notes: string | null;
  reviewed_at: string | null;
  created_at: string;
};

export function UniversityFundingTab({ universityId }: { universityId: string }) {
  const qc = useQueryClient();
  const [notes, setNotes] = useState<Record<string, string>>({});

  const overview = useQuery({
    queryKey: ["uni-funding-overview", universityId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc(
        "university_funding_overview" as never,
        { _university_id: universityId } as never,
      );
      if (error) throw error;
      return data as unknown as Overview;
    },
  });
  const requests = useQuery({
    queryKey: ["uni-gap-requests", universityId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc(
        "university_gap_requests" as never,
        { _university_id: universityId } as never,
      );
      if (error) throw error;
      return (data ?? []) as unknown as GapRow[];
    },
  });

  const decide = useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: string;
      status: "approved" | "rejected" | "under_review";
    }) => {
      const { error } = await supabase.rpc(
        "university_decide_gap_request" as never,
        { _id: id, _status: status, _notes: notes[id] ?? null } as never,
      );
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(
        v.status === "approved"
          ? "Request approved"
          : v.status === "rejected"
            ? "Request declined"
            : "Marked under review",
      );
      void qc.invalidateQueries({ queryKey: ["uni-gap-requests", universityId] });
      void qc.invalidateQueries({ queryKey: ["uni-funding-overview", universityId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const g = overview.data?.gap;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          [
            "Gap requests waiting",
            g ? String(g.pending) : "—",
            g ? rand(g.requested) + " requested" : "",
          ],
          ["Approved", g ? String(g.approved) : "—", g ? rand(g.approved_amount) : ""],
          ["Declined", g ? String(g.rejected) : "—", ""],
          [
            "Funded students (latest year)",
            overview.data?.by_year[0] ? String(overview.data.by_year[0].students) : "0",
            overview.data?.by_year[0]
              ? `${overview.data.by_year[0].academic_year} · ${rand(overview.data.by_year[0].amount)}`
              : "No list uploaded",
          ],
        ].map(([t, v, s]) => (
          <Card key={t}>
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">{t}</div>
              <div className="mt-1 text-2xl font-semibold">
                {overview.isLoading ? <Skeleton className="h-7 w-16" /> : v}
              </div>
              {s ? <div className="text-xs text-muted-foreground">{s}</div> : null}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Funded-list totals</CardTitle>
          <CardDescription>
            From bursary lists uploaded for this university on Funded list check.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {overview.error ? (
            <p className="text-sm text-destructive">{(overview.error as Error).message}</p>
          ) : !overview.data?.by_year.length ? (
            <p className="text-sm text-muted-foreground">No funded list uploaded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="py-2">Year</th>
                    <th>Students</th>
                    <th>Total amount</th>
                    <th>University rows</th>
                    <th>Funder rows</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.data.by_year.map((y) => (
                    <tr key={y.academic_year} className="border-t">
                      <td className="py-2">{y.academic_year}</td>
                      <td>{y.students}</td>
                      <td>{rand(y.amount)}</td>
                      <td>{y.from_university}</td>
                      <td>{y.from_funders}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Gap-funding requests</CardTitle>
          <CardDescription>
            Students at this university asking to cover the gap between their award and the rent.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {requests.isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : requests.error ? (
            <p className="text-sm text-destructive">{(requests.error as Error).message}</p>
          ) : !requests.data?.length ? (
            <p className="text-sm text-muted-foreground">No gap-funding requests yet.</p>
          ) : (
            requests.data.map((r) => {
              const open = r.status === "submitted" || r.status === "under_review";
              return (
                <div key={r.id} className="rounded-lg border p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-medium">
                      {r.student_name}
                      {r.residence ? (
                        <span className="text-muted-foreground"> · {r.residence}</span>
                      ) : null}
                    </div>
                    <Badge
                      variant={
                        r.status === "approved"
                          ? "default"
                          : r.status === "rejected"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {r.status.replace("_", " ")}
                    </Badge>
                  </div>
                  <div className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-4">
                    <span>Award: {rand(r.nsfas_award)}</span>
                    <span>Rent: {rand(r.landlord_rate)}</span>
                    <span>
                      Shortfall: {rand(r.monthly_shortfall)} × {r.months_needed ?? 0}
                    </span>
                    <span className="font-medium text-foreground">
                      Total: {rand(r.total_requested)}
                    </span>
                  </div>
                  {r.reason ? <p className="text-sm">{r.reason}</p> : null}
                  {open ? (
                    <>
                      <Textarea
                        placeholder="Note to the student (optional)"
                        value={notes[r.id] ?? ""}
                        onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          disabled={decide.isPending}
                          onClick={() => decide.mutate({ id: r.id, status: "approved" })}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={decide.isPending}
                          onClick={() => decide.mutate({ id: r.id, status: "rejected" })}
                        >
                          Decline
                        </Button>
                        {r.status === "submitted" ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={decide.isPending}
                            onClick={() => decide.mutate({ id: r.id, status: "under_review" })}
                          >
                            Mark under review
                          </Button>
                        ) : null}
                      </div>
                    </>
                  ) : r.reviewer_notes ? (
                    <p className="text-xs text-muted-foreground">Note: {r.reviewer_notes}</p>
                  ) : null}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
