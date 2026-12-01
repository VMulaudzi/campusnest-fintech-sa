import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Send, Mail, MessageCircle, Bell } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { sendResidentBroadcast, type ResidentBroadcastResult } from "@/lib/resident-broadcast.functions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type MessageRecipient = { id: string; name: string; accommodationId: string; room?: string };

/**
 * Compose a message to a whole building, a selected group, or one resident —
 * delivered to the portal, by email and over WhatsApp.
 */
export function ResidentMessageDialog({
  accommodations,
  recipients,
}: {
  accommodations: Array<{ id: string; name: string }>;
  recipients: MessageRecipient[];
}) {
  const qc = useQueryClient();
  const broadcast = useServerFn(sendResidentBroadcast);
  const [open, setOpen] = useState(false);
  const [accommodationId, setAccommodationId] = useState(accommodations[0]?.id ?? "");
  const [audience, setAudience] = useState<"building" | "selected">("building");
  const [selected, setSelected] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [portal, setPortal] = useState(true);
  const [email, setEmail] = useState(true);
  const [whatsapp, setWhatsapp] = useState(false);
  const [links, setLinks] = useState<Array<{ name: string; url: string }>>([]);

  const options = useMemo(
    () => recipients.filter((r) => r.accommodationId === accommodationId),
    [recipients, accommodationId],
  );

  const send = useMutation({
    mutationFn: async (): Promise<ResidentBroadcastResult> =>
      broadcast({
        data: {
          accommodationId,
          studentIds: audience === "selected" ? selected : [],
          subject: subject.trim(),
          body: body.trim(),
          channels: { portal, email, whatsapp },
        },
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["provider-dashboard", "messages"] });
      const parts = [`${res.recipients} resident${res.recipients === 1 ? "" : "s"}`];
      if (portal) parts.push("portal notice posted");
      if (email) parts.push(`${res.email.sent} email${res.email.sent === 1 ? "" : "s"} sent`);
      if (whatsapp && res.whatsapp.sent) parts.push(`${res.whatsapp.sent} WhatsApp sent`);
      toast.success(parts.join(" · "));
      if (res.notice) toast.info(res.notice);
      setLinks(res.whatsapp.links);
      if (res.whatsapp.links.length === 0) {
        setSubject("");
        setBody("");
        setOpen(false);
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const disabled =
    send.isPending ||
    !accommodationId ||
    !subject.trim() ||
    !body.trim() ||
    (!portal && !email && !whatsapp) ||
    (audience === "selected" && selected.length === 0);

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setLinks([]); }}>
      <DialogTrigger asChild>
        <Button><Send className="mr-1 h-4 w-4" />New message</Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Message residents</DialogTitle>
          <DialogDescription>Send to one student or everyone in a building — portal, email and WhatsApp.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <Label>Residence</Label>
            <Select value={accommodationId} onValueChange={(v) => { setAccommodationId(v); setSelected([]); }}>
              <SelectTrigger><SelectValue placeholder="Select residence" /></SelectTrigger>
              <SelectContent>
                {accommodations.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>Send to</Label>
            <Select value={audience} onValueChange={(v) => setAudience(v as "building" | "selected")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="building">Everyone in this building</SelectItem>
                <SelectItem value="selected">Selected students</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {audience === "selected" ? (
            <div>
              <div className="flex items-center justify-between">
                <Label>Students ({selected.length} selected)</Label>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(options.map((o) => o.id))}>Select all</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
                </div>
              </div>
              <ScrollArea className="mt-1 h-40 rounded-md border p-2">
                {options.length === 0 ? (
                  <p className="p-2 text-sm text-muted-foreground">No active residents in this building.</p>
                ) : options.map((r) => (
                  <label key={r.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-2 text-sm hover:bg-muted">
                    <Checkbox checked={selected.includes(r.id)} onCheckedChange={() => toggle(r.id)} />
                    <span className="break-words">{r.name}{r.room ? ` — ${r.room}` : ""}</span>
                  </label>
                ))}
              </ScrollArea>
            </div>
          ) : null}

          <fieldset>
            <legend className="text-sm font-medium">Channels</legend>
            <div className="mt-1 flex flex-wrap gap-4">
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <Checkbox checked={portal} onCheckedChange={(v) => setPortal(Boolean(v))} />
                <Bell className="h-4 w-4" aria-hidden />Portal
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <Checkbox checked={email} onCheckedChange={(v) => setEmail(Boolean(v))} />
                <Mail className="h-4 w-4" aria-hidden />Email
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <Checkbox checked={whatsapp} onCheckedChange={(v) => setWhatsapp(Boolean(v))} />
                <MessageCircle className="h-4 w-4" aria-hidden />WhatsApp
              </label>
            </div>
          </fieldset>

          <div>
            <Label htmlFor="rm-subject">Subject</Label>
            <Input id="rm-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Water interruption on Saturday" />
          </div>
          <div>
            <Label htmlFor="rm-body">Message</Label>
            <Textarea id="rm-body" rows={6} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write your message to residents…" />
          </div>

          {links.length > 0 ? (
            <div className="rounded-md border border-accent/40 bg-accent/5 p-3">
              <p className="text-sm font-medium">Open each WhatsApp chat</p>
              <p className="text-xs text-muted-foreground">Automatic WhatsApp sending isn’t connected yet — tap a name to send from your own WhatsApp.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {links.map((l) => (
                  <Button key={l.url} asChild size="sm" variant="outline">
                    <a href={l.url} target="_blank" rel="noreferrer">{l.name}</a>
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Close</Button>
          <Button onClick={() => send.mutate()} disabled={disabled}>
            {send.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
