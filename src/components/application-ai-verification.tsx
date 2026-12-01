import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { verifyApplicationDocuments } from "@/lib/application-ai.functions";
import type { DocumentCheck, VerificationResult } from "@/lib/application-ai";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

const STATUS_STYLE: Record<string, string> = {
  pass: "bg-success-soft text-success-ink dark:bg-success dark:text-success-soft",
  warn: "bg-warning-soft text-warning dark:bg-warning dark:text-warning-soft",
  fail: "bg-destructive/15 text-destructive",
  missing: "bg-muted text-muted-foreground",
};

const STATUS_LABEL: Record<string, string> = {
  pass: "Verified",
  warn: "Needs a look",
  fail: "Mismatch",
  missing: "Missing",
};

export function ApplicationAiVerification({ applicationId }: { applicationId: string }) {
  const qc = useQueryClient();
  const run = useServerFn(verifyApplicationDocuments);
  const [busy, setBusy] = useState(false);

  const stored = useQuery({
    queryKey: ["application-ai-verification", applicationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("applications")
        .select("ai_verification, ai_verification_status, ai_verified_at")
        .eq("id", applicationId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });

  const result = (stored.data?.ai_verification ?? null) as VerificationResult | null;

  const verify = async () => {
    if (!window.confirm("This sends the applicant's ID copy and documents to an AI service for a suggested reading. The result is advisory only — a staff member must still check the documents personally before approving. Continue?")) return;
    setBusy(true);
    try {
      await run({ data: { applicationId } });
      await qc.invalidateQueries({ queryKey: ["application-ai-verification", applicationId] });
      toast.success("AI suggestion ready — please confirm the documents yourself.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not run the document check.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-t pt-3">
      <div className="flex items-center justify-between">
        <Label className="text-xs">AI document suggestion (advisory only)</Label>
        <Button size="sm" variant="outline" className="h-7" onClick={verify} disabled={busy}>
          {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />}
          {result ? "Re-check" : "Run check"}
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Suggests whether the ID copy matches the applicant and the year on the registration and funding proof. This is
        not identity verification — a staff member must check the documents personally before any decision.
      </p>

      {!result ? (
        <p className="mt-2 text-xs text-muted-foreground">No check has been run for this application yet.</p>
      ) : (
        <div className="mt-2 space-y-2">
          <div className="flex items-center gap-2">
            <Badge className={STATUS_STYLE[result.status]}>{STATUS_LABEL[result.status] ?? result.status}</Badge>
            <span className="text-xs text-muted-foreground">
              Checked {stored.data?.ai_verified_at ? new Date(stored.data.ai_verified_at).toLocaleString() : "—"}
            </span>
          </div>
          <p className="rounded bg-muted p-2 text-xs">{result.summary}</p>
          <div className="space-y-1.5">
            {(result.checks ?? []).map((c: DocumentCheck) => (
              <div key={c.key} className="rounded-md border px-2 py-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{c.label}</span>
                  <Badge className={STATUS_STYLE[c.status]}>{STATUS_LABEL[c.status] ?? c.status}</Badge>
                </div>
                <p className="mt-1 text-muted-foreground">{c.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
