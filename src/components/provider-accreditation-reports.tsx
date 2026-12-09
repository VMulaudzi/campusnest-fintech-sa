import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Award, Download, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadScorecardCsvForApp, downloadScorecardPdfForApp } from "@/lib/scorecard-pdf";

type App = {
  id: string;
  accommodation_id: string;
  reference: string | null;
  status: string;
  total_score: number | null;
  pass_status: string | null;
  score_computed_at: string | null;
  scorecard_id: string | null;
  accommodations: { name: string } | null;
};

const passLabel = (s: string | null) =>
  s === "accredit"
    ? "Accredit"
    : s === "conditional"
      ? "Conditional"
      : s === "reject"
        ? "Not met"
        : "In progress";

/** Accreditation reports (PDF + CSV) for the buildings a provider can see. */
export function ProviderAccreditationReports({ accIds }: { accIds: string[] }) {
  const [busy, setBusy] = useState<string | null>(null);

  const q = useQuery({
    enabled: accIds.length > 0,
    queryKey: ["provider-dashboard", "accreditation-reports", accIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_applications")
        .select(
          "id, accommodation_id, reference, status, total_score, pass_status, score_computed_at, scorecard_id, accommodations(name)",
        )
        .in("accommodation_id", accIds)
        .order("score_computed_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as App[];
    },
  });

  const run = async (id: string, kind: "pdf" | "csv") => {
    setBusy(`${id}-${kind}`);
    try {
      if (kind === "pdf") await downloadScorecardPdfForApp(id);
      else await downloadScorecardCsvForApp(id);
      toast.success(`Accreditation report downloaded (${kind.toUpperCase()})`);
    } catch (e) {
      toast.error((e as Error).message || "Could not generate the report");
    } finally {
      setBusy(null);
    }
  };

  if (!accIds.length) return null;

  return (
    <Card className="mb-6">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Award className="h-4 w-4 text-primary" /> Accreditation reports
        </CardTitle>
        <CardDescription>
          Download the accreditation scorecard report for each of your buildings as PDF or CSV.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {q.isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading reports…
          </div>
        )}
        {q.error && <div className="text-sm text-destructive">{(q.error as Error).message}</div>}
        {!q.isLoading && !q.error && (q.data ?? []).length === 0 && (
          <div className="text-sm text-muted-foreground">
            No accreditation assessments on record yet.
          </div>
        )}
        {(q.data ?? []).map((a) => (
          <div
            key={a.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{a.accommodations?.name ?? "Building"}</span>
                <Badge variant="outline" className="capitalize">
                  {a.status.replaceAll("_", " ")}
                </Badge>
                <Badge variant={a.pass_status === "accredit" ? "default" : "secondary"}>
                  {passLabel(a.pass_status)}
                </Badge>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {a.reference ? `Ref ${a.reference} · ` : ""}
                Score {a.total_score ?? 0}%
                {a.score_computed_at
                  ? ` · Assessed ${new Date(a.score_computed_at).toLocaleDateString("en-ZA")}`
                  : ""}
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={!a.scorecard_id || busy === `${a.id}-pdf`}
                onClick={() => void run(a.id, "pdf")}
              >
                {busy === `${a.id}-pdf` ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Download className="mr-1 h-4 w-4" />
                )}{" "}
                PDF
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!a.scorecard_id || busy === `${a.id}-csv`}
                onClick={() => void run(a.id, "csv")}
              >
                {busy === `${a.id}-csv` ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="mr-1 h-4 w-4" />
                )}{" "}
                CSV
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
