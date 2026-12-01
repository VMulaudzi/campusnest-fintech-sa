import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { MessageCircle, Plus, Send, Wallet } from "lucide-react";
import { toast } from "sonner";
import { sendWhatsappMessage, markWhatsappThreadRead } from "@/lib/whatsapp.functions";
import { usePaddleCheckout } from "@/hooks/usePaddleCheckout";

export const Route = createFileRoute("/admin/whatsapp")({
  head: () => ({
    meta: [
      { title: "WhatsApp messages — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Chat with your students on WhatsApp from inside Grow-Link, see their replies, and top up message credits.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="whatsapp">
      <Page />
    </RequireModule>
  ),
});

type Thread = {
  id: string;
  phone: string;
  display_name: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  last_direction: string | null;
  unread_count: number;
};

type Message = {
  id: string;
  direction: string;
  body: string;
  status: string;
  error: string | null;
  created_at: string;
};

type Bundle = {
  key: string;
  label: string;
  credits: number;
  base_cost_cents: number;
  markup_percent: number;
  currency: string;
  active: boolean;
  sort_order: number;
};

const money = (cents: number, currency = "ZAR") =>
  new Intl.NumberFormat("en-ZA", { style: "currency", currency }).format(cents / 100);

const sellCents = (b: Bundle) => Math.round(b.base_cost_cents * (1 + Number(b.markup_percent) / 100));

function timeOf(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-ZA", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function Page() {
  const qc = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [newPhone, setNewPhone] = useState("");
  const [newName, setNewName] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const send = useServerFn(sendWhatsappMessage);
  const markRead = useServerFn(markWhatsappThreadRead);
  const { openCheckout, loading: checkoutLoading } = usePaddleCheckout();

  const wallet = useQuery({
    queryKey: ["whatsapp-wallet"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) return { balance: 0, email: null as string | null, userId: null as string | null };
      const { data } = await supabase
        .from("whatsapp_credit_wallets")
        .select("balance")
        .eq("owner_user_id", uid)
        .maybeSingle();
      return {
        balance: Number((data as { balance?: number } | null)?.balance ?? 0),
        email: auth.user?.email ?? null,
        userId: uid,
      };
    },
  });

  const bundles = useQuery({
    queryKey: ["whatsapp-bundles"],
    queryFn: async (): Promise<Bundle[]> => {
      const { data, error } = await supabase
        .from("whatsapp_credit_bundles")
        .select("key, label, credits, base_cost_cents, markup_percent, currency, active, sort_order")
        .eq("active", true)
        .order("sort_order");
      if (error) throw new Error(error.message);
      return (data ?? []) as Bundle[];
    },
  });

  const threads = useQuery({
    queryKey: ["whatsapp-threads"],
    refetchInterval: 20000,
    queryFn: async (): Promise<Thread[]> => {
      const { data, error } = await supabase
        .from("whatsapp_threads")
        .select("id, phone, display_name, last_message_at, last_message_preview, last_direction, unread_count")
        .eq("archived", false)
        .order("last_message_at", { ascending: false, nullsFirst: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return (data ?? []) as Thread[];
    },
  });

  const messages = useQuery({
    queryKey: ["whatsapp-messages", activeId],
    enabled: !!activeId,
    refetchInterval: 15000,
    queryFn: async (): Promise<Message[]> => {
      const { data, error } = await supabase
        .from("whatsapp_messages")
        .select("id, direction, body, status, error, created_at")
        .eq("thread_id", activeId!)
        .order("created_at")
        .limit(500);
      if (error) throw new Error(error.message);
      return (data ?? []) as Message[];
    },
  });

  const active = useMemo(() => threads.data?.find((t) => t.id === activeId) ?? null, [threads.data, activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.data?.length, activeId]);

  useEffect(() => {
    if (activeId && active && active.unread_count > 0) {
      markRead({ data: { threadId: activeId } })
        .then(() => qc.invalidateQueries({ queryKey: ["whatsapp-threads"] }))
        .catch(() => undefined);
    }
  }, [activeId, active?.unread_count]);

  const sendMutation = useMutation({
    mutationFn: async (vars: { threadId?: string; phone?: string; displayName?: string; body: string }) =>
      send({ data: vars }),
    onSuccess: (res) => {
      setDraft("");
      setActiveId(res.threadId);
      setNewOpen(false);
      setNewPhone("");
      setNewName("");
      qc.invalidateQueries({ queryKey: ["whatsapp-threads"] });
      qc.invalidateQueries({ queryKey: ["whatsapp-messages", res.threadId] });
      qc.invalidateQueries({ queryKey: ["whatsapp-wallet"] });
      toast.success(`Message sent — ${res.balance} credits left`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const buy = async (bundle: Bundle) => {
    const uid = wallet.data?.userId;
    if (!uid) {
      toast.error("Please sign in again before buying credits.");
      return;
    }
    try {
      await openCheckout({
        priceId: bundle.key,
        quantity: 1,
        customerEmail: wallet.data?.email ?? undefined,
        customData: { userId: uid },
        successUrl: `${window.location.origin}/admin/whatsapp?purchase=success`,
      });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const balance = wallet.data?.balance ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp messages"
        description="Chat with your students on WhatsApp from inside Grow-Link. Each message you send uses one credit; replies are free."
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Wallet className="h-4 w-4" /> Message credits
            </CardTitle>
            <CardDescription>
              {wallet.isLoading ? "Checking your balance…" : `${balance} credit${balance === 1 ? "" : "s"} available`}
            </CardDescription>
          </div>
          <Dialog>
            <DialogTrigger asChild>
              <Button size="sm">Buy credits</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Buy WhatsApp credits</DialogTitle>
                <DialogDescription>
                  One credit sends one WhatsApp message. Prices are what Grow-Link pays the network plus a small
                  handling fee.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                {(bundles.data ?? []).map((b) => (
                  <div key={b.key} className="flex items-center justify-between rounded-lg border p-3">
                    <div>
                      <p className="font-medium">{b.label}</p>
                      <p className="text-sm text-muted-foreground">
                        {b.credits} messages · {money(Math.round(sellCents(b) / b.credits), b.currency)} each
                      </p>
                    </div>
                    <Button size="sm" disabled={checkoutLoading} onClick={() => buy(b)}>
                      {money(sellCents(b), b.currency)}
                    </Button>
                  </div>
                ))}
                {bundles.isLoading && <Skeleton className="h-16 w-full" />}
              </div>
            </DialogContent>
          </Dialog>
        </CardHeader>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card className="h-[560px] overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between gap-2 py-4">
            <CardTitle className="text-base">Conversations</CardTitle>
            <Dialog open={newOpen} onOpenChange={setNewOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="outline">
                  <Plus className="mr-1 h-4 w-4" /> New
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Start a WhatsApp chat</DialogTitle>
                  <DialogDescription>Enter the student's mobile number and your first message.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <Input placeholder="082 123 4567" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
                  <Input placeholder="Student name (optional)" value={newName} onChange={(e) => setNewName(e.target.value)} />
                  <Textarea
                    placeholder="Type your message…"
                    rows={4}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                </div>
                <DialogFooter>
                  <Button
                    disabled={sendMutation.isPending || !newPhone.trim() || !draft.trim()}
                    onClick={() =>
                      sendMutation.mutate({ phone: newPhone.trim(), displayName: newName.trim(), body: draft.trim() })
                    }
                  >
                    <Send className="mr-1 h-4 w-4" /> Send
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardHeader>
          <CardContent className="h-[480px] space-y-1 overflow-y-auto p-2">
            {threads.isLoading && <Skeleton className="h-16 w-full" />}
            {!threads.isLoading && (threads.data ?? []).length === 0 && (
              <p className="p-4 text-sm text-muted-foreground">
                No conversations yet. Start one with the “New” button.
              </p>
            )}
            {(threads.data ?? []).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveId(t.id)}
                className={`w-full rounded-md p-3 text-left transition-colors hover:bg-muted ${
                  activeId === t.id ? "bg-muted" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{t.display_name || t.phone}</span>
                  {t.unread_count > 0 && <Badge>{t.unread_count}</Badge>}
                </div>
                <p className="truncate text-xs text-muted-foreground">{t.last_message_preview ?? "No messages yet"}</p>
                <p className="text-[11px] text-muted-foreground">{timeOf(t.last_message_at)}</p>
              </button>
            ))}
          </CardContent>
        </Card>

        <Card className="flex h-[560px] flex-col">
          <CardHeader className="py-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageCircle className="h-4 w-4" />
              {active ? active.display_name || active.phone : "Select a conversation"}
            </CardTitle>
            {active && <CardDescription>{active.phone}</CardDescription>}
          </CardHeader>
          <CardContent className="flex-1 space-y-3 overflow-y-auto">
            {!active && <p className="text-sm text-muted-foreground">Pick a conversation on the left to read it.</p>}
            {active && messages.isLoading && <Skeleton className="h-20 w-full" />}
            {(messages.data ?? []).map((m) => (
              <div
                key={m.id}
                className={`max-w-[75%] rounded-lg px-3 py-2 text-sm ${
                  m.direction === "outbound"
                    ? "ml-auto bg-primary text-primary-foreground"
                    : "mr-auto bg-muted text-foreground"
                }`}
              >
                <p className="whitespace-pre-wrap">{m.body}</p>
                <p className="mt-1 text-[11px] opacity-70">
                  {timeOf(m.created_at)}
                  {m.direction === "outbound" ? ` · ${m.status}` : ""}
                </p>
              </div>
            ))}
            <div ref={bottomRef} />
          </CardContent>
          {active && (
            <div className="flex items-end gap-2 border-t p-3">
              <Textarea
                rows={2}
                placeholder={balance > 0 ? "Type a message…" : "Buy credits to send messages"}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                disabled={balance < 1}
              />
              <Button
                disabled={sendMutation.isPending || !draft.trim() || balance < 1}
                onClick={() => sendMutation.mutate({ threadId: active.id, body: draft.trim() })}
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
