import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import {
  Lock,
  Info,
  CheckCircle2,
  CreditCard,
  Loader2,
  Save,
  History as HistoryIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { usePaddleCheckout } from "@/hooks/usePaddleCheckout";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import { getPaddleEnvironment } from "@/lib/paddle";
import { RequireModule } from "@/components/require-module";

export const Route = createFileRoute("/admin/self-accreditation")({
  head: () => ({
    meta: [
      { title: "Self-accreditation assessment — Grow-Link" },
      {
        name: "description",
        content:
          "Run a paid self-assessment against accreditation criteria to prepare for university and bursary accreditation processes.",
      },
      { property: "og:title", content: "Self-accreditation assessment — Grow-Link" },
      {
        property: "og:description",
        content: "Prepare for university and bursary accreditation with a private self-assessment.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="self_accreditation">
      <Page />
    </RequireModule>
  ),
});

const FEE = "R500";

const SECTIONS: Array<{ title: string; items: string[] }> = [
  {
    title: "Health, safety & fire",
    items: [
      "Valid fire clearance certificate on file",
      "Fire extinguishers serviced within the last 12 months",
      "Emergency exits signed, unobstructed and tested",
      "Evacuation plan displayed on every floor",
      "First aid kits stocked and accessible",
    ],
  },
  {
    title: "Building compliance",
    items: [
      "Municipal occupancy certificate available",
      "Valid electrical compliance certificate (CoC)",
      "Water and sanitation compliant with local by-laws",
      "Annual pest control programme in place",
      "Public liability insurance current",
    ],
  },
  {
    title: "Room & living standards",
    items: [
      "Minimum floor area per bed met in every room",
      "Each bed has a desk, chair, wardrobe and lockable storage",
      "Natural light and ventilation in all bedrooms",
      "Heating, hot water and reliable electricity supply",
      "Bathroom-to-student ratio within accepted norms",
    ],
  },
  {
    title: "Security",
    items: [
      "Controlled access at the main entrance",
      "CCTV covering entrances and common areas",
      "24/7 security presence or monitored alarm",
      "Perimeter fencing and lighting in good condition",
      "Visitor register and after-hours policy enforced",
    ],
  },
  {
    title: "Management & governance",
    items: [
      "Signed lease and house rules issued to every resident",
      "Documented maintenance logging and turnaround process",
      "Complaints and disciplinary procedure published",
      "House committee or resident representative in place",
      "Staff vetted and trained on student wellbeing",
    ],
  },
  {
    title: "Records & reporting",
    items: [
      "Up-to-date resident register with allocations per bed",
      "Intake and exit asset verification records kept",
      "Invoices and payment records reconciled monthly",
      "Incident register maintained",
      "Records retained for the required period",
    ],
  },
];

const TOTAL = SECTIONS.reduce((n, s) => n + s.items.length, 0);

function Disclaimer() {
  return (
    <Alert>
      <Info className="h-4 w-4" />
      <AlertTitle>This is a self-assessment, not an accreditation</AlertTitle>
      <AlertDescription className="space-y-2">
        <p>
          This tool lets you assess your own residence against common accreditation criteria in
          preparation for any accreditation process run by a university, bursary funder or other
          authority.
        </p>
        <p>
          The results are for your own internal use only. They are <strong>not</strong> a university
          or bursary accreditation, they are not submitted to any institution, and they do not
          guarantee or influence the outcome of an official accreditation. Grow-Link does not verify
          the answers you provide.
        </p>
      </AlertDescription>
    </Alert>
  );
}

function Paywall({
  priceId,
  fee,
  isRepeat,
  onRefresh,
  checking,
}: {
  priceId: string;
  fee: string;
  isRepeat: boolean;
  onRefresh: () => void;
  checking: boolean;
}) {
  const { openCheckout, loading } = usePaddleCheckout();

  const pay = async () => {
    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) {
      toast.error("Please sign in again before paying.");
      return;
    }
    try {
      await openCheckout({
        priceId,
        quantity: 1,
        customerEmail: user.email ?? undefined,
        customData: { userId: user.id },
        successUrl: `${window.location.origin}/admin/billing/receipt?checkout=success&from=self-accreditation`,
      });
    } catch (e) {
      console.error(e);
      toast.error("Could not open the payment window. Please try again.");
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="h-4 w-4" /> Unlock the self-assessment
          </CardTitle>
          <CardDescription>
            {isRepeat
              ? "You have used your first assessment. Every repeat assessment is charged at the lower repeat rate."
              : "A once-off fee gives you the full criteria checklist and a readiness score."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <PaymentTestModeBanner />
          <div className="flex items-end gap-2">
            <span className="font-serif text-4xl font-semibold">{fee}</span>
            <span className="pb-1 text-sm text-muted-foreground">
              {isRepeat ? "per repeat assessment" : "once-off, first assessment"}
            </span>
          </div>
          <Separator />
          <ul className="space-y-2 text-sm">
            {[
              `${TOTAL} criteria across ${SECTIONS.length} categories`,
              "Live readiness score as you work through the list",
              "Category-by-category gap summary",
              isRepeat
                ? "Repeat assessments are charged at R300 each"
                : "Your first assessment is R500; repeats are R300",
            ].map((f) => (
              <li key={f} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 text-primary" />
                <span>{f}</span>
              </li>
            ))}
          </ul>
          <Button className="w-full" onClick={() => void pay()} disabled={loading || checking}>
            {loading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <CreditCard className="mr-2 h-4 w-4" aria-hidden />
            )}
            Pay {fee} and start
          </Button>
          <Button variant="ghost" className="w-full" onClick={onRefresh} disabled={checking}>
            {checking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
            Already paid? Refresh access
          </Button>
          <p className="text-xs text-muted-foreground">
            Payment is processed securely by our payments provider. Access unlocks as soon as the
            payment is confirmed.
          </p>
        </CardContent>
      </Card>
      <div className="space-y-4">
        <Disclaimer />
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">What you are assessed on</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {SECTIONS.map((s) => (
              <Badge key={s.title} variant="secondary">
                {s.title}
              </Badge>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

type SavedAssessment = {
  id: string;
  responses: Record<string, boolean>;
  items_met: number;
  items_total: number;
  score_pct: number;
  note: string | null;
  created_at: string;
};

function bandFor(pct: number) {
  return pct >= 85 ? "Strong readiness" : pct >= 60 ? "Partial readiness" : "Significant gaps";
}

function Assessment({ purchaseId }: { purchaseId: string }) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [history, setHistory] = useState<SavedAssessment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");

  const done = useMemo(() => Object.values(checked).filter(Boolean).length, [checked]);
  const pct = Math.round((done / TOTAL) * 100);
  const band = bandFor(pct);
  const last = history[0];
  const delta = last ? pct - last.score_pct : null;

  const load = async () => {
    const { data, error } = await supabase
      .from("provider_self_assessments")
      .select("id, responses, items_met, items_total, score_pct, note, created_at")
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) {
      toast.error("Could not load your saved assessments.");
      setLoading(false);
      return;
    }
    const rows = (data ?? []).map((r) => ({
      ...r,
      responses: (r.responses ?? {}) as Record<string, boolean>,
    })) as SavedAssessment[];
    setHistory(rows);
    if (rows[0]) setChecked(rows[0].responses);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const save = async () => {
    setSaving(true);
    const { error } = await supabase.from("provider_self_assessments").insert({
      responses: checked,
      items_met: done,
      items_total: TOTAL,
      score_pct: pct,
      note: note.trim() || null,
    });
    setSaving(false);
    if (error) {
      toast.error("Could not save this assessment. Please try again.");
      return;
    }
    // First save uses up this paid assessment; further assessments are charged again.
    await supabase
      .from("self_assessment_purchases")
      .update({ consumed_at: new Date().toISOString() })
      .eq("id", purchaseId)
      .is("consumed_at", null);
    setNote("");
    toast.success("Assessment saved to your account.");
    await load();
  };

  return (
    <div className="space-y-6">
      <Disclaimer />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Readiness score</CardTitle>
          <CardDescription>Indicative only — based entirely on your own answers.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-end justify-between">
            <span className="font-serif text-3xl font-semibold">{pct}%</span>
            <Badge variant={pct >= 85 ? "default" : "secondary"}>{band}</Badge>
          </div>
          <Progress value={pct} aria-label={`Self-assessment readiness ${pct} percent`} />
          <p className="text-sm text-muted-foreground">
            {done} of {TOTAL} criteria marked as met.
            {delta !== null && (
              <span className="ml-1">
                {delta === 0
                  ? "Unchanged since your last save."
                  : `${delta > 0 ? "Up" : "Down"} ${Math.abs(delta)} points since your last save.`}
              </span>
            )}
          </p>
          <Separator />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (e.g. after fire equipment service)"
              aria-label="Note for this saved assessment"
              className="sm:max-w-sm"
            />
            <Button onClick={() => void save()} disabled={saving || loading}>
              {saving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Save className="mr-2 h-4 w-4" aria-hidden />
              )}
              Save to my account
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {SECTIONS.map((section) => {
          const met = section.items.filter((i) => checked[`${section.title}|${i}`]).length;
          return (
            <Card key={section.title}>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{section.title}</CardTitle>
                <CardDescription>
                  {met} of {section.items.length} met
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {section.items.map((item) => {
                  const key = `${section.title}|${item}`;
                  return (
                    <label key={key} className="flex items-start gap-3 text-sm">
                      <Checkbox
                        checked={!!checked[key]}
                        onCheckedChange={(v) => setChecked((c) => ({ ...c, [key]: v === true }))}
                        aria-label={item}
                      />
                      <span>{item}</span>
                    </label>
                  );
                })}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <HistoryIcon className="h-4 w-4" aria-hidden /> Your saved assessments
          </CardTitle>
          <CardDescription>Every save is kept so you can track progress over time.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading your history…
            </p>
          ) : history.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing saved yet — complete the checklist and save.
            </p>
          ) : (
            history.map((h, i) => {
              const prev = history[i + 1];
              const change = prev ? h.score_pct - prev.score_pct : null;
              return (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium">
                      {new Date(h.created_at).toLocaleString("en-ZA", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </p>
                    <p className="text-muted-foreground">
                      {h.items_met} of {h.items_total} met · {bandFor(h.score_pct)}
                      {h.note ? ` · ${h.note}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {change !== null && change !== 0 && (
                      <Badge variant="secondary">{change > 0 ? `+${change}` : change} pts</Badge>
                    )}
                    <Badge variant={h.score_pct >= 85 ? "default" : "outline"}>
                      {h.score_pct}%
                    </Badge>
                    <Button size="sm" variant="ghost" onClick={() => setChecked(h.responses)}>
                      Load
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Saved results are stored on your own account and are for your own consumption. They are not
        shared with universities or bursary funders and carry no accreditation status.
      </p>
    </div>
  );
}

type Purchase = {
  id: string;
  consumed_at: string | null;
  status: string;
  flagged: boolean | null;
  refunded_at: string | null;
};

function Page() {
  const [checking, setChecking] = useState(true);
  const [openPurchase, setOpenPurchase] = useState<Purchase | null>(null);
  const [purchaseCount, setPurchaseCount] = useState(0);
  const [reversed, setReversed] = useState<Purchase[]>([]);

  const refresh = async () => {
    setChecking(true);
    const { data, error } = await supabase
      .from("self_assessment_purchases")
      .select("id, consumed_at, status, flagged, refunded_at")
      .eq("environment", getPaddleEnvironment())
      .order("created_at", { ascending: true });
    setChecking(false);
    if (error) {
      toast.error("Could not check your assessment purchases.");
      return;
    }
    const all = (data ?? []) as Purchase[];
    // Refunded or charged-back payments no longer grant access.
    const paid = all.filter((r) => r.status === "completed");
    setReversed(all.filter((r) => r.status === "refunded" || r.status === "chargeback"));
    setPurchaseCount(paid.length);
    setOpenPurchase(paid.find((r) => !r.consumed_at) ?? null);
  };

  useEffect(() => {
    void refresh();
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") === "success") {
      toast.success("Payment received — unlocking your assessment.");
      const t = window.setTimeout(() => void refresh(), 4000);
      return () => window.clearTimeout(t);
    }
    return;
  }, []);

  const isRepeat = purchaseCount > 0;
  const priceId = isRepeat ? "self_accreditation_repeat" : "self_accreditation_first";
  const fee = isRepeat ? "R300" : "R500";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Self-accreditation assessment"
        description="Privately assess your residence against accreditation criteria before an official university or bursary process."
      />
      {reversed.length > 0 ? (
        <div
          role="status"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          <p className="font-medium">
            {reversed.some((r) => r.status === "chargeback")
              ? "A payment for this assessment was charged back."
              : "A payment for this assessment was refunded."}
          </p>
          <p className="mt-1">
            {reversed.some((r) => r.flagged)
              ? "An assessment you already completed is linked to that payment and has been flagged for review. Please settle the payment to keep the result valid."
              : "That assessment has been locked again. You can purchase a new assessment below at any time."}
          </p>
        </div>
      ) : null}
      {checking && !openPurchase ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking your access…
        </p>
      ) : openPurchase ? (
        <Assessment purchaseId={openPurchase.id} />
      ) : (
        <Paywall
          priceId={priceId}
          fee={fee}
          isRepeat={isRepeat}
          onRefresh={() => void refresh()}
          checking={checking}
        />
      )}
    </div>
  );
}
