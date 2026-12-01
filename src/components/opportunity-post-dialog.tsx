import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { OPPORTUNITY_TYPES } from "@/lib/nexus-fields";
import { EMPTY_OPPORTUNITY_DRAFT, validateOpportunityDraft, type OpportunityDraft } from "@/lib/alumni-office";

/** One opportunity form shared by the alumni office (university and partner posts) and the partner portal. */
export function OpportunityPostDialog({
  title,
  description,
  submitLabel,
  initial,
  onSubmit,
  onClose,
}: {
  title: string;
  description: string;
  submitLabel: string;
  initial?: Partial<OpportunityDraft>;
  onSubmit: (d: OpportunityDraft) => Promise<void>;
  onClose: () => void;
}) {
  const [f, setF] = useState<OpportunityDraft>({ ...EMPTY_OPPORTUNITY_DRAFT, ...initial });
  const save = useMutation({
    mutationFn: async () => {
      const problem = validateOpportunityDraft(f, new Date().toISOString().slice(0, 10));
      if (problem) throw new Error(problem);
      await onSubmit({
        ...f,
        title: f.title.trim(),
        location: f.location.trim(),
        application_url: f.application_url.trim(),
        description: f.description.trim(),
      });
    },
    onSuccess: onClose,
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="op-title">Title</Label>
            <Input id="op-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="op-type">Type</Label>
            <Select value={f.type} onValueChange={(v) => setF({ ...f, type: v })}>
              <SelectTrigger id="op-type"><SelectValue /></SelectTrigger>
              <SelectContent>
                {OPPORTUNITY_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="op-closes">Closing date</Label>
            <Input id="op-closes" type="date" value={f.closes_at} onChange={(e) => setF({ ...f, closes_at: e.target.value })} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="op-loc">Location</Label>
            <Input id="op-loc" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="e.g. Mbombela or Remote" />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="op-url">Apply link</Label>
            <Input id="op-url" value={f.application_url} onChange={(e) => setF({ ...f, application_url: e.target.value })} placeholder="https://" />
            <p className="text-xs text-muted-foreground">Use the link to this exact listing so students land on the right apply page.</p>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="op-desc">Description</Label>
            <Textarea id="op-desc" rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : submitLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
