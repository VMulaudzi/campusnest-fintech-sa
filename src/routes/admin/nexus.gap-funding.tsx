import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/nexus/gap-funding")({
  head: () => ({
    meta: [{ title: "Gap funding — Grow-Link Nexus" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

type Req = {
  id: string;
  user_id: string;
  status: string;
  nsfas_award: number | null;
  landlord_rate: number | null;
  monthly_shortfall: number;
  months_needed: number;
  total_requested: number;
  reason: string | null;
  reviewer_notes: string | null;
  created_at: string;
  accommodation?: { name: string } | null;
};

function Page() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["gap-requests"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gap_funding_requests")
        .select("*, accommodation:accommodations(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Req[];
    },
  });

  const [notes, setNotes] = useState<Record<string, string>>({});
  const decide = useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: string;
      status: "approved" | "rejected" | "under_review" | "funded";
    }) => {
      const { error } = await supabase
        .from("gap_funding_requests")
        .update({
          status,
          reviewer_notes: notes[id] ?? null,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Updated");
      qc.invalidateQueries({ queryKey: ["gap-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div>
      <PageHeader
        title="Gap funding requests"
        description="Student requests to top up NSFAS accommodation shortfalls."
      />
      <div className="grid gap-4">
        {(data ?? []).map((r) => (
          <Card key={r.id}>
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        r.status === "submitted"
                          ? "default"
                          : r.status === "approved" || r.status === "funded"
                            ? "secondary"
                            : "outline"
                      }
                    >
                      {r.status}
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      {new Date(r.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="mt-2 grid gap-1 text-sm">
                    <div>
                      <span className="text-muted-foreground">Accommodation:</span>{" "}
                      {r.accommodation?.name ?? "—"}
                    </div>
                    <div>
                      <span className="text-muted-foreground">NSFAS award:</span> R
                      {r.nsfas_award ?? "—"} / mo ·{" "}
                      <span className="text-muted-foreground">Landlord:</span> R
                      {r.landlord_rate ?? "—"} / mo
                    </div>
                    <div>
                      <span className="text-muted-foreground">Shortfall:</span> R
                      {r.monthly_shortfall} × {r.months_needed} mo ={" "}
                      <strong>R{r.total_requested}</strong>
                    </div>
                    {r.reason && <div className="mt-1 text-muted-foreground">{r.reason}</div>}
                    {r.reviewer_notes && (
                      <div className="mt-1 rounded bg-muted p-2 text-xs">
                        Reviewer: {r.reviewer_notes}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              {(r.status === "submitted" || r.status === "under_review") && (
                <div className="mt-3 space-y-2">
                  <Textarea
                    placeholder="Reviewer notes (optional)"
                    value={notes[r.id] ?? ""}
                    onChange={(e) => setNotes((s) => ({ ...s, [r.id]: e.target.value }))}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      onClick={() => decide.mutate({ id: r.id, status: "approved" })}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => decide.mutate({ id: r.id, status: "funded" })}
                    >
                      Mark funded
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => decide.mutate({ id: r.id, status: "under_review" })}
                    >
                      Under review
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => decide.mutate({ id: r.id, status: "rejected" })}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
        {(!data || data.length === 0) && (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              No gap funding requests yet.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
