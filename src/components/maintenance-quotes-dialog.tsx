import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, History, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type QuoteRow = {
  id: string;
  provider_id: string | null;
  provider_name: string | null;
  amount: number;
  lead_time_days: number | null;
  valid_until: string | null;
  notes: string | null;
  status: string;
  decision_reason: string | null;
  decided_at: string | null;
  created_at: string;
  service_providers: { name: string; trade: string | null } | null;
};

type AuditRow = {
  id: string;
  action: string;
  summary: string;
  actor_email: string | null;
  created_at: string;
};

const money = (n: number | null | undefined) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-ZA") : "—");

const TONE: Record<string, string> = {
  submitted: "border-amber-500/50 text-amber-700 dark:text-amber-400",
  accepted: "border-accent/50 text-accent-ink",
  declined: "border-destructive/40 text-destructive",
  withdrawn: "text-muted-foreground",
};

/**
 * Landlord view of every quotation received for one job: compare the prices and
 * lead times side by side, then accept one (which declines the rest) or decline
 * with a written reason. Every decision is stamped on the job activity log.
 */
export function MaintenanceQuotesDialog({
  requestId,
  requestTitle,
  jobCardNumber,
  trigger,
}: {
  requestId: string;
  requestTitle: string;
  jobCardNumber?: string | null;
  trigger: React.ReactNode;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [providerId, setProviderId] = useState<string>("");
  const [providerName, setProviderName] = useState("");
  const [amount, setAmount] = useState("");
  const [leadTime, setLeadTime] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [notes, setNotes] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const quotesQ = useQuery({
    enabled: open,
    queryKey: ["maintenance-quotes", requestId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("maintenance_quotes")
        .select(
          "id, provider_id, provider_name, amount, lead_time_days, valid_until, notes, status, decision_reason, decided_at, created_at, service_providers(name, trade)",
        )
        .eq("request_id", requestId)
        .order("amount", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as QuoteRow[];
    },
  });

  const providersQ = useQuery({
    enabled: open,
    queryKey: ["maintenance-quote-providers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("service_providers")
        .select("id, name, trade")
        .order("name");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; trade: string | null }[];
    },
  });

  const auditQ = useQuery({
    enabled: open,
    queryKey: ["maintenance-quote-audit", requestId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("maintenance_request_audit")
        .select("id, action, summary, actor_email, created_at")
        .eq("request_id", requestId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as AuditRow[];
    },
  });

  const quotes = quotesQ.data ?? [];
  const open_quotes = quotes.filter((q) => q.status === "submitted");
  const cheapestId = useMemo(() => {
    if (open_quotes.length < 2) return null;
    return open_quotes.reduce((a, b) => (Number(a.amount) <= Number(b.amount) ? a : b)).id;
  }, [open_quotes]);
  const fastestId = useMemo(() => {
    const withLead = open_quotes.filter((q) => q.lead_time_days != null);
    if (withLead.length < 2) return null;
    return withLead.reduce((a, b) => ((a.lead_time_days ?? 0) <= (b.lead_time_days ?? 0) ? a : b))
      .id;
  }, [open_quotes]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["maintenance-quotes", requestId] });
    void qc.invalidateQueries({ queryKey: ["maintenance-quote-audit", requestId] });
    void qc.invalidateQueries({
      predicate: (q) => String(q.queryKey[0] ?? "").includes("maintenance"),
    });
  };

  const addQuote = useMutation({
    mutationFn: async () => {
      const value = Number(amount);
      if (!Number.isFinite(value) || value <= 0) throw new Error("Enter the quoted amount.");
      const name = providerId
        ? ((providersQ.data ?? []).find((p) => p.id === providerId)?.name ?? null)
        : providerName.trim() || null;
      if (!providerId && !name) throw new Error("Pick a contractor or type their name.");
      const { error } = await supabase.from("maintenance_quotes").insert({
        request_id: requestId,
        provider_id: providerId || null,
        provider_name: name,
        amount: value,
        lead_time_days: leadTime.trim() === "" ? null : Number(leadTime),
        valid_until: validUntil || null,
        notes: notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Quotation captured.");
      setAdding(false);
      setProviderId("");
      setProviderName("");
      setAmount("");
      setLeadTime("");
      setValidUntil("");
      setNotes("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const decide = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const reason = (reasons[id] ?? "").trim();
      if (!approve && !reason) throw new Error("Give the contractor a reason for declining.");
      const { error } = await (
        supabase as unknown as {
          rpc: (
            fn: string,
            args: Record<string, unknown>,
          ) => Promise<{ error: { message: string } | null }>;
        }
      ).rpc("decide_quote", { _quote_id: id, _approve: approve, _reason: reason || null });
      if (error) throw new Error(error.message);
      return approve;
    },
    onSuccess: (approve) => {
      toast.success(approve ? "Quotation accepted — work can start." : "Quotation declined.");
      setReasons({});
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Quotations — {requestTitle}</DialogTitle>
          <DialogDescription>
            {jobCardNumber ? `Job card ${jobCardNumber}. ` : ""}
            Compare the quotations you received, then accept one before work starts. Accepting a
            quotation declines the others.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-muted-foreground">
            {quotesQ.isLoading
              ? "Loading…"
              : `${quotes.length} quotation${quotes.length === 1 ? "" : "s"} on file`}
          </span>
          <Button size="sm" variant="outline" onClick={() => setAdding((v) => !v)}>
            <Plus className="mr-1 h-4 w-4" /> {adding ? "Cancel" : "Add a quotation"}
          </Button>
        </div>

        {adding ? (
          <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Contractor on file</Label>
              <Select value={providerId} onValueChange={setProviderId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a contractor…" />
                </SelectTrigger>
                <SelectContent>
                  {(providersQ.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                      {p.trade ? ` · ${p.trade}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="q-other">Or type a name</Label>
              <Input
                id="q-other"
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                placeholder="Contractor not on the list"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="q-amount">Quoted amount (R)</Label>
              <Input
                id="q-amount"
                type="number"
                min={0}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="q-lead">Days to complete</Label>
              <Input
                id="q-lead"
                type="number"
                min={0}
                value={leadTime}
                onChange={(e) => setLeadTime(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="q-valid">Quotation valid until</Label>
              <Input
                id="q-valid"
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="q-notes">What the price covers</Label>
              <Textarea
                id="q-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Button onClick={() => addQuote.mutate()} disabled={addQuote.isPending}>
                {addQuote.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
                Save quotation
              </Button>
            </div>
          </div>
        ) : null}

        <div className="space-y-3">
          {!quotesQ.isLoading && quotes.length === 0 ? (
            <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
              No quotations yet for this job.
            </p>
          ) : null}

          {quotes.map((q) => {
            const name = q.provider_name ?? q.service_providers?.name ?? "Contractor";
            const pending = q.status === "submitted";
            return (
              <div key={q.id} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{name}</span>
                      <Badge variant="outline" className={`capitalize ${TONE[q.status] ?? ""}`}>
                        {q.status === "submitted" ? "awaiting decision" : q.status}
                      </Badge>
                      {q.id === cheapestId ? (
                        <Badge variant="secondary" className="text-[10px]">
                          Lowest price
                        </Badge>
                      ) : null}
                      {q.id === fastestId ? (
                        <Badge variant="secondary" className="text-[10px]">
                          Quickest
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {[
                        q.lead_time_days != null ? `${q.lead_time_days} day(s) to complete` : null,
                        q.valid_until ? `Valid until ${q.valid_until}` : null,
                        `Received ${when(q.created_at)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <span className="text-lg font-semibold">{money(q.amount)}</span>
                </div>

                {q.notes ? (
                  <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                    {q.notes}
                  </p>
                ) : null}

                {q.decision_reason ? (
                  <p className="mt-2 rounded-md bg-muted p-2 text-xs">
                    Decision note: {q.decision_reason}{" "}
                    <span className="text-muted-foreground">({when(q.decided_at)})</span>
                  </p>
                ) : null}

                {pending ? (
                  <div className="mt-3 space-y-2">
                    <Label htmlFor={`reason-${q.id}`} className="text-xs">
                      Note to the contractor (required to decline)
                    </Label>
                    <Textarea
                      id={`reason-${q.id}`}
                      rows={2}
                      value={reasons[q.id] ?? ""}
                      onChange={(e) => setReasons((p) => ({ ...p, [q.id]: e.target.value }))}
                      placeholder="Approved — please attend this week / Too high against the other quotes…"
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => decide.mutate({ id: q.id, approve: true })}
                        disabled={decide.isPending}
                      >
                        <Check className="mr-1 h-4 w-4" /> Accept this quote
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => decide.mutate({ id: q.id, approve: false })}
                        disabled={decide.isPending}
                      >
                        <X className="mr-1 h-4 w-4" /> Decline
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="rounded-lg border">
          <div className="flex items-center gap-2 border-b px-3 py-2 text-xs font-medium text-muted-foreground">
            <History className="h-3.5 w-3.5" /> Job activity — who did what, and when
          </div>
          <ul className="max-h-56 divide-y overflow-y-auto text-sm">
            {(auditQ.data ?? []).length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-muted-foreground">
                No activity recorded yet.
              </li>
            ) : (
              (auditQ.data ?? []).map((a) => (
                <li key={a.id} className="px-3 py-2">
                  <p>{a.summary}</p>
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" /> {when(a.created_at)} · {a.actor_email ?? "system"}{" "}
                    · {a.action.replaceAll("_", " ")}
                  </p>
                </li>
              ))
            )}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
