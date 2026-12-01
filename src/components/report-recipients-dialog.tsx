import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Mail, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";

export type ReportRecipient = {
  id: string;
  report_key: string;
  full_name: string;
  email: string;
  organization: string | null;
  role_note: string | null;
  frequency: "weekly" | "monthly";
  is_active: boolean;
};

const emptyDraft = {
  full_name: "",
  email: "",
  organization: "",
  role_note: "",
  frequency: "monthly" as "weekly" | "monthly",
};

export function useReportRecipients(reportKey: string) {
  return useQuery({
    queryKey: ["report-recipients", reportKey],
    queryFn: async (): Promise<ReportRecipient[]> => {
      const { data, error } = await (supabase as any)
        .from("analytics_report_recipients")
        .select("*")
        .eq("report_key", reportKey)
        .order("full_name");
      if (error) throw error;
      return (data ?? []) as ReportRecipient[];
    },
  });
}

export function ReportRecipientsDialog({ reportKey }: { reportKey: string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const qc = useQueryClient();
  const { data: recipients = [], isLoading } = useReportRecipients(reportKey);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["report-recipients", reportKey] });

  const addRecipient = useMutation({
    mutationFn: async () => {
      const email = draft.email.trim().toLowerCase();
      if (!draft.full_name.trim()) throw new Error("Add the stakeholder's name.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
      const { error } = await (supabase as any).from("analytics_report_recipients").insert({
        report_key: reportKey,
        full_name: draft.full_name.trim(),
        email,
        organization: draft.organization.trim() || null,
        role_note: draft.role_note.trim() || null,
        frequency: draft.frequency,
      });
      if (error) throw new Error(error.message.includes("duplicate") ? "That email is already on the list." : error.message);
    },
    onSuccess: () => {
      setDraft(emptyDraft);
      invalidate();
      toast.success("Stakeholder added");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateRecipient = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<ReportRecipient> }) => {
      const { error } = await (supabase as any)
        .from("analytics_report_recipients")
        .update(patch)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message),
  });

  const removeRecipient = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("analytics_report_recipients").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      toast.success("Stakeholder removed");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const weekly = recipients.filter((r) => r.is_active && r.frequency === "weekly").length;
  const monthly = recipients.filter((r) => r.is_active && r.frequency === "monthly").length;

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Mail className="mr-2 h-4 w-4" /> Recipients
        <span className="ml-2 hidden text-xs text-muted-foreground sm:inline">
          ({weekly} weekly · {monthly} monthly)
        </span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Report recipients</DialogTitle>
            <DialogDescription>
              Stakeholders who receive the opportunity analytics report. Choose weekly or monthly delivery per
              person.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label className="text-xs" htmlFor="rec-name">Full name</Label>
              <Input
                id="rec-name"
                value={draft.full_name}
                onChange={(e) => setDraft((d) => ({ ...d, full_name: e.target.value }))}
                placeholder="e.g. Thandi Mokoena"
              />
            </div>
            <div>
              <Label className="text-xs" htmlFor="rec-email">Email</Label>
              <Input
                id="rec-email"
                type="email"
                value={draft.email}
                onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                placeholder="name@organisation.co.za"
              />
            </div>
            <div>
              <Label className="text-xs" htmlFor="rec-org">Organisation</Label>
              <Input
                id="rec-org"
                value={draft.organization}
                onChange={(e) => setDraft((d) => ({ ...d, organization: e.target.value }))}
                placeholder="e.g. Bursary funder"
              />
            </div>
            <div>
              <Label className="text-xs">Frequency</Label>
              <Select
                value={draft.frequency}
                onValueChange={(v) => setDraft((d) => ({ ...d, frequency: v as "weekly" | "monthly" }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs" htmlFor="rec-note">Role / note (optional)</Label>
              <Input
                id="rec-note"
                value={draft.role_note}
                onChange={(e) => setDraft((d) => ({ ...d, role_note: e.target.value }))}
                placeholder="e.g. Board pack — needs funnel section"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button onClick={() => addRecipient.mutate()} disabled={addRecipient.isPending}>
              <UserPlus className="mr-2 h-4 w-4" /> Add stakeholder
            </Button>
          </div>

          <Separator />

          <div className="space-y-2">
            {isLoading ? (
              <p className="text-sm text-muted-foreground">Loading recipients…</p>
            ) : recipients.length === 0 ? (
              <p className="text-sm text-muted-foreground">No stakeholders yet. Add your first recipient above.</p>
            ) : (
              recipients.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
                  <div className="min-w-[180px] flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{r.full_name}</span>
                      {!r.is_active && <Badge variant="secondary">Paused</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {r.email}
                      {r.organization ? ` · ${r.organization}` : ""}
                      {r.role_note ? ` · ${r.role_note}` : ""}
                    </p>
                  </div>
                  <Select
                    value={r.frequency}
                    onValueChange={(v) => updateRecipient.mutate({ id: r.id, patch: { frequency: v as "weekly" | "monthly" } })}
                  >
                    <SelectTrigger className="w-[130px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="weekly">Weekly</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                    </SelectContent>
                  </Select>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={r.is_active}
                      aria-label={`Toggle delivery for ${r.full_name}`}
                      onCheckedChange={(v) => updateRecipient.mutate({ id: r.id, patch: { is_active: v } })}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${r.full_name}`}
                      onClick={() => removeRecipient.mutate(r.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
