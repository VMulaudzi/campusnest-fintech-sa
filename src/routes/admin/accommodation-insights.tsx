import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { accommodationInsights } from "@/lib/application-ai.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/accommodation-insights")({
  head: () => ({
    meta: [
      { title: "Accommodation insights — Grow-Link" },
      {
        name: "description",
        content: "Automated performance reports and answers for the Grow-Link residence portfolio.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="ai_insights">
      <InsightsPage />
    </RequireModule>
  ),
});

const PROMPTS = [
  "Which residences have the weakest application-to-allocation conversion, and why?",
  "Summarise open maintenance risk by category and residence.",
  "Where do we have vacancy risk for the next academic year?",
  "Which applications are likely to stall on document verification?",
];

function InsightsPage() {
  const run = useServerFn(accommodationInsights);
  const [prompt, setPrompt] = useState("");
  const [campusId, setCampusId] = useState("all");
  const [accommodationId, setAccommodationId] = useState("all");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<string | null>(null);

  const campuses = useQuery({
    queryKey: ["insight-campuses"],
    queryFn: async () =>
      (await supabase.from("campuses").select("id, name").order("name")).data ?? [],
  });
  const accs = useQuery({
    queryKey: ["insight-accs", campusId],
    queryFn: async () => {
      let q = supabase.from("accommodations").select("id, name").order("name");
      if (campusId !== "all") q = q.eq("campus_id", campusId);
      return (await q).data ?? [];
    },
  });

  const generate = async (question?: string) => {
    setBusy(true);
    setReport(null);
    try {
      const res = await run({
        data: {
          prompt: question ?? prompt,
          campusId: campusId === "all" ? undefined : campusId,
          accommodationId: accommodationId === "all" ? undefined : accommodationId,
        },
      });
      setReport(res.report);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate the report.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accommodation insights"
        description="Ask questions about the residence portfolio, or generate a performance report from live application, allocation and maintenance data."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Scope & prompt</CardTitle>
          <CardDescription>
            Narrow the data set, then ask anything — answers use only your live Grow-Link data.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              value={campusId}
              onValueChange={(v) => {
                setCampusId(v);
                setAccommodationId("all");
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="All campuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All campuses</SelectItem>
                {(campuses.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={accommodationId} onValueChange={setAccommodationId}>
              <SelectTrigger>
                <SelectValue placeholder="All residences" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All residences</SelectItem>
                {(accs.data ?? []).map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Leave blank for a general performance report, or ask a specific question…"
          />

          <div className="flex flex-wrap gap-2">
            {PROMPTS.map((p) => (
              <Button
                key={p}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setPrompt(p);
                  void generate(p);
                }}
                disabled={busy}
              >
                {p}
              </Button>
            ))}
          </div>

          <Button onClick={() => void generate()} disabled={busy}>
            {busy ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="mr-2 h-4 w-4" />
            )}
            Generate report
          </Button>
        </CardContent>
      </Card>

      {report && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Report</CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{report}</pre>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
