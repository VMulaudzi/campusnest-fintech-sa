import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { CURRENT_CONSENT_VERSION, STUDENT_CONSENTS, recordConsent, type ConsentType } from "@/lib/consent";

export const Route = createFileRoute("/portal/consent")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Your privacy consent — Grow-Link Student Portal" },
      { name: "description", content: "Choose how Grow-Link may use your personal information under POPIA." },
      { property: "og:title", content: "Your privacy consent — Grow-Link" },
      { property: "og:description", content: "Choose how Grow-Link may use your personal information under POPIA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConsentPage,
});

function ConsentPage() {
  const navigate = useNavigate();
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const ready = STUDENT_CONSENTS.filter((c) => c.required).every((c) => ticks[c.type]);

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("Please sign in again.");
      for (const c of STUDENT_CONSENTS) {
        if (ticks[c.type]) await recordConsent(data.user.id, c.type as ConsentType, { userAgent: navigator.userAgent });
      }
      toast.success("Thanks — your choices are saved.");
      window.dispatchEvent(new Event("growlink:consent-saved"));
      navigate({ to: "/portal/home" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader>
        <CardTitle className="font-serif">Before you continue: your privacy</CardTitle>
        <CardDescription>
          South Africa's POPIA law says we must ask how we may use your information. Read the{" "}
          <Link to="/privacy-policy" className="underline">privacy policy</Link> (version {CURRENT_CONSENT_VERSION}).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {STUDENT_CONSENTS.map((c) => (
          <label key={c.type} className="flex gap-3 rounded-lg border p-3">
            <Checkbox checked={!!ticks[c.type]} onCheckedChange={(v) => setTicks((t) => ({ ...t, [c.type]: v === true }))} />
            <span className="space-y-1">
              <span className="flex flex-wrap items-center gap-2 font-medium">
                {c.label}
                <Badge variant={c.required ? "default" : "secondary"}>{c.required ? "Required" : "Optional"}</Badge>
              </span>
              <span className="block text-sm text-muted-foreground">{c.detail}</span>
            </span>
          </label>
        ))}
        <p className="text-xs text-muted-foreground">
          You can withdraw optional choices and ask for a copy or deletion of your information at any time on the My privacy page.
        </p>
        <Button className="w-full" disabled={!ready || saving} onClick={save}>
          {saving ? "Saving…" : "Agree and continue"}
        </Button>
      </CardContent>
    </Card>
  );
}
