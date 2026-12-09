import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Target, Trash2 } from "lucide-react";
import { toast } from "sonner";

export type FeedbackTarget = {
  type: "room" | "common_area" | "building";
  key: string;
  label: string;
  building: string;
  score: number;
  accommodationId: string | null;
};

type FeedbackRow = {
  id: string;
  target_type: string;
  target_key: string;
  target_label: string;
  building_label: string;
  predicted_score: number;
  window_months: number;
  outcome: string;
  notes: string | null;
  created_at: string;
  recorded_by: string;
};

const OUTCOMES: Record<
  string,
  { label: string; variant: "default" | "secondary" | "outline" | "destructive" }
> = {
  escalated: { label: "Escalated as flagged", variant: "destructive" },
  partly: { label: "Partly escalated", variant: "secondary" },
  not_escalated: { label: "Did not escalate", variant: "outline" },
  too_early: { label: "Too early to tell", variant: "outline" },
};

const TYPE_LABEL: Record<string, string> = {
  room: "Room",
  common_area: "Common area",
  building: "Building",
};

export function MaintenanceForecastFeedback({
  targets,
  windowMonths,
}: {
  targets: FeedbackTarget[];
  windowMonths: number;
}) {
  const qc = useQueryClient();
  const [targetKey, setTargetKey] = useState<string>("");
  const [outcome, setOutcome] = useState<string>("escalated");
  const [notes, setNotes] = useState("");

  const feedback = useQuery({
    queryKey: ["maintenance-forecast-feedback"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("maintenance_forecast_feedback")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as FeedbackRow[];
    },
  });

  const rows = useMemo(() => feedback.data ?? [], [feedback.data]);

  const accuracy = useMemo(() => {
    const scored = rows.filter((r) => r.outcome !== "too_early");
    const hits = scored.filter((r) => r.outcome === "escalated").length;
    const partial = scored.filter((r) => r.outcome === "partly").length;
    const misses = scored.filter((r) => r.outcome === "not_escalated").length;
    const rate =
      scored.length === 0 ? null : Math.round(((hits + partial * 0.5) / scored.length) * 100);
    return {
      scored: scored.length,
      hits,
      partial,
      misses,
      rate,
      pending: rows.length - scored.length,
    };
  }, [rows]);

  const save = useMutation({
    mutationFn: async () => {
      const t = targets.find((x) => `${x.type}:${x.key}` === targetKey);
      if (!t) throw new Error("Pick a flagged location first.");
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Sign in to record feedback.");
      const { error } = await supabase.from("maintenance_forecast_feedback").insert({
        accommodation_id: t.accommodationId,
        target_type: t.type,
        target_key: t.key,
        target_label: t.label,
        building_label: t.building,
        predicted_score: Math.round(t.score),
        window_months: windowMonths,
        outcome,
        notes: notes.trim() || null,
        recorded_by: auth.user.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Outcome recorded");
      setNotes("");
      void qc.invalidateQueries({ queryKey: ["maintenance-forecast-feedback"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("maintenance_forecast_feedback").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Entry removed");
      void qc.invalidateQueries({ queryKey: ["maintenance-forecast-feedback"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Forecast accuracy feedback</CardTitle>
        <CardDescription>
          Record whether each flagged high-demand location actually escalated, so accuracy can be
          tracked over time.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-md border p-3">
            <p className="text-xs uppercase text-muted-foreground">Accuracy</p>
            <p className="mt-1 text-2xl font-semibold">
              {accuracy.rate === null ? "—" : `${accuracy.rate}%`}
            </p>
            <p className="text-xs text-muted-foreground">{accuracy.scored} scored reviews</p>
          </div>
          <div className="rounded-md border p-3">
            <p className="text-xs uppercase text-muted-foreground">Escalated</p>
            <p className="mt-1 text-2xl font-semibold">{accuracy.hits}</p>
          </div>
          <div className="rounded-md border p-3">
            <p className="text-xs uppercase text-muted-foreground">Did not escalate</p>
            <p className="mt-1 text-2xl font-semibold">{accuracy.misses}</p>
          </div>
          <div className="rounded-md border p-3">
            <p className="text-xs uppercase text-muted-foreground">Awaiting outcome</p>
            <p className="mt-1 text-2xl font-semibold">{accuracy.pending}</p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="mf-target" className="mb-1 block text-xs text-muted-foreground">
              Flagged location
            </label>
            <Select value={targetKey} onValueChange={setTargetKey}>
              <SelectTrigger id="mf-target">
                <SelectValue placeholder="Pick a flagged location" />
              </SelectTrigger>
              <SelectContent>
                {targets.length === 0 ? (
                  <SelectItem value="none" disabled>
                    Run an analysis first
                  </SelectItem>
                ) : (
                  targets.map((t) => (
                    <SelectItem key={`${t.type}:${t.key}`} value={`${t.type}:${t.key}`}>
                      {TYPE_LABEL[t.type]} · {t.label} — {t.building} ({t.score})
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label htmlFor="mf-outcome" className="mb-1 block text-xs text-muted-foreground">
              What actually happened?
            </label>
            <Select value={outcome} onValueChange={setOutcome}>
              <SelectTrigger id="mf-outcome">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(OUTCOMES).map(([value, o]) => (
                  <SelectItem key={value} value={value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div>
          <label htmlFor="mf-notes" className="mb-1 block text-xs text-muted-foreground">
            Notes (optional)
          </label>
          <Textarea
            id="mf-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="What escalated, what was done, anything the model missed."
            rows={2}
            maxLength={800}
          />
        </div>

        <Button onClick={() => save.mutate()} disabled={save.isPending || !targetKey}>
          {save.isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Target className="mr-2 h-4 w-4" aria-hidden="true" />
          )}
          Record outcome
        </Button>

        <div>
          <h3 className="mb-2 text-sm font-medium">Review history</h3>
          {feedback.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No outcomes recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <caption className="sr-only">Recorded forecast outcomes</caption>
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th scope="col" className="py-2 pr-3">
                      Location
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Building
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Flagged score
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Outcome
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Notes
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Recorded
                    </th>
                    <th scope="col" className="py-2">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const o = OUTCOMES[r.outcome] ?? {
                      label: r.outcome,
                      variant: "outline" as const,
                    };
                    return (
                      <tr key={r.id} className="border-b last:border-0">
                        <td className="py-2 pr-3 font-medium">
                          {TYPE_LABEL[r.target_type] ?? r.target_type} · {r.target_label}
                        </td>
                        <td className="py-2 pr-3 text-muted-foreground">
                          {r.building_label || "—"}
                        </td>
                        <td className="py-2 pr-3">{r.predicted_score}</td>
                        <td className="py-2 pr-3">
                          <Badge variant={o.variant}>{o.label}</Badge>
                        </td>
                        <td className="py-2 pr-3 text-muted-foreground">{r.notes ?? "—"}</td>
                        <td className="py-2 pr-3 text-muted-foreground">
                          {new Date(r.created_at).toLocaleDateString("en-ZA")}
                        </td>
                        <td className="py-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Remove feedback for ${r.target_label}`}
                            onClick={() => remove.mutate(r.id)}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
