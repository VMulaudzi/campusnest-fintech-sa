import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Mail, MessageCircle, RefreshCw, CheckCheck, Check, Eye, AlertTriangle, Clock } from "lucide-react";

type MessageRow = {
  id: string;
  channel: string;
  recipient: string;
  subject: string | null;
  body: string;
  status: string;
  error: string | null;
  context: string | null;
  created_at: string;
  delivered_at: string | null;
  read_at: string | null;
  failed_at: string | null;
};

type EventRow = {
  id: string;
  message_id: string;
  status: string;
  detail: string | null;
  source: string;
  occurred_at: string;
};

const when = (iso: string) => new Date(iso).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" });

const statusMeta = (status: string): { label: string; className: string; Icon: typeof Check } => {
  switch (status) {
    case "read":
    case "opened":
      return { label: "Read", className: "bg-success-soft text-success-ink", Icon: Eye };
    case "delivered":
      return { label: "Delivered", className: "bg-success-soft text-success-ink", Icon: CheckCheck };
    case "clicked":
      return { label: "Link clicked", className: "bg-success-soft text-success-ink", Icon: Eye };
    case "sent":
      return { label: "Sent", className: "bg-info-soft text-info", Icon: Check };
    case "queued":
      return { label: "Queued", className: "bg-muted text-muted-foreground", Icon: Clock };
    case "pending_channel":
      return { label: "Channel not connected", className: "bg-warning-soft text-warning", Icon: AlertTriangle };
    case "delayed":
      return { label: "Delayed", className: "bg-warning-soft text-warning", Icon: Clock };
    case "bounced":
    case "undelivered":
    case "failed":
    case "complained":
      return { label: status.charAt(0).toUpperCase() + status.slice(1), className: "bg-destructive/10 text-destructive", Icon: AlertTriangle };
    default:
      return { label: status.replaceAll("_", " "), className: "bg-muted text-muted-foreground", Icon: Clock };
  }
};

const contextLabel = (context: string | null) => {
  if (!context) return "Notification";
  if (context.includes("provider_assigned")) return "Job referral";
  if (context.includes("due_reminder:overdue")) return "Overdue reminder";
  if (context.includes("due_reminder:due_24h")) return "24-hour reminder";
  if (context.includes("due_reminder:due_72h")) return "3-day reminder";
  if (context.includes("quotation")) return "Quotation";
  return "Notification";
};

export function MessageTimelineDialog({
  requestId,
  requestTitle,
  trigger,
}: {
  requestId: string;
  requestTitle: string;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  const query = useQuery({
    queryKey: ["message-timeline", requestId],
    enabled: open,
    queryFn: async () => {
      const { data: messages, error } = await supabase
        .from("message_log")
        .select("id, channel, recipient, subject, body, status, error, context, created_at, delivered_at, read_at, failed_at")
        .like("context", `maintenance:${requestId}%`)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      const rows = (messages ?? []) as MessageRow[];
      if (!rows.length) return { messages: rows, events: [] as EventRow[] };
      const { data: events, error: evErr } = await supabase
        .from("message_events")
        .select("id, message_id, status, detail, source, occurred_at")
        .in("message_id", rows.map((m) => m.id))
        .order("occurred_at", { ascending: true });
      if (evErr) throw new Error(evErr.message);
      return { messages: rows, events: (events ?? []) as EventRow[] };
    },
  });

  const messages = query.data?.messages ?? [];
  const events = query.data?.events ?? [];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Notification delivery timeline</DialogTitle>
          <DialogDescription>
            Email and WhatsApp notifications sent to the service provider for “{requestTitle}”, with delivery and read status.
          </DialogDescription>
        </DialogHeader>

        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => query.refetch()} disabled={query.isFetching}>
            <RefreshCw className={`mr-2 h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        <ScrollArea className="max-h-[60vh] pr-3">
          {query.isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Loading message history…</p>
          ) : query.error ? (
            <p className="py-8 text-center text-sm text-destructive">{(query.error as Error).message}</p>
          ) : messages.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No provider notifications have been sent for this job yet.
            </p>
          ) : (
            <div className="space-y-4">
              {messages.map((m) => {
                const meta = statusMeta(m.status);
                const timeline = events.filter((e) => e.message_id === m.id);
                const Channel = m.channel === "whatsapp" ? MessageCircle : Mail;
                return (
                  <div key={m.id} className="rounded-lg border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Channel className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm font-medium">
                          {m.channel === "whatsapp" ? "WhatsApp" : "Email"} · {contextLabel(m.context)}
                        </span>
                      </div>
                      <Badge className={meta.className}>{meta.label}</Badge>
                    </div>

                    <div className="mt-1 text-xs text-muted-foreground">
                      To {m.recipient} · sent {when(m.created_at)}
                      {m.subject ? <> · {m.subject}</> : null}
                    </div>

                    <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
                      <div className="rounded-md bg-muted/50 p-2">
                        <div className="text-muted-foreground">Delivered</div>
                        <div className="font-medium">{m.delivered_at ? when(m.delivered_at) : "—"}</div>
                      </div>
                      <div className="rounded-md bg-muted/50 p-2">
                        <div className="text-muted-foreground">{m.channel === "whatsapp" ? "Read" : "Opened"}</div>
                        <div className="font-medium">{m.read_at ? when(m.read_at) : "—"}</div>
                      </div>
                      <div className="rounded-md bg-muted/50 p-2">
                        <div className="text-muted-foreground">Failed</div>
                        <div className="font-medium">{m.failed_at ? when(m.failed_at) : "—"}</div>
                      </div>
                    </div>

                    <ol className="mt-3 space-y-2 border-l pl-4">
                      {timeline.map((e) => {
                        const em = statusMeta(e.status);
                        const EIcon = em.Icon;
                        return (
                          <li key={e.id} className="relative text-xs">
                            <span className="absolute -left-[21px] flex h-4 w-4 items-center justify-center rounded-full bg-background">
                              <EIcon className="h-3 w-3 text-muted-foreground" />
                            </span>
                            <span className="font-medium">{em.label}</span>
                            <span className="text-muted-foreground"> · {when(e.occurred_at)} · {e.source}</span>
                            {e.detail ? <div className="text-muted-foreground">{e.detail}</div> : null}
                          </li>
                        );
                      })}
                      {timeline.length === 0 ? (
                        <li className="text-xs text-muted-foreground">No status updates recorded yet.</li>
                      ) : null}
                    </ol>

                    {m.error ? <p className="mt-2 text-xs text-destructive">{m.error}</p> : null}
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
