import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { ROLE_LABELS, type AppRole } from "@/lib/rbac";
import { PRESETS } from "@/lib/role-presets";
import { createAdminInvite, revokeAdminInvite } from "@/lib/admin-invites.functions";
import { Copy, Mail, Send, Ban } from "lucide-react";

type InviteRow = {
  id: string;
  email: string;
  roles: AppRole[];
  status: string;
  note: string | null;
  expires_at: string;
  created_at: string;
  accepted_at: string | null;
};

const STATUS_VARIANT: Record<string, "secondary" | "outline" | "destructive"> = {
  pending: "outline",
  accepted: "secondary",
  revoked: "destructive",
};

/** Super-admin panel for inviting new console users by email with a one-time signup link. */
export function AdminInvitationsCard() {
  const qc = useQueryClient();
  const create = useServerFn(createAdminInvite);
  const revoke = useServerFn(revokeAdminInvite);

  const [email, setEmail] = useState("");
  const [presetKey, setPresetKey] = useState<string>(PRESETS[0].key);
  const [note, setNote] = useState("");
  const [lastLink, setLastLink] = useState<{ email: string; link: string } | null>(null);

  const invitesQ = useQuery({
    queryKey: ["admin-invitations"],
    queryFn: async (): Promise<InviteRow[]> => {
      const { data, error } = await supabase
        .from("admin_invitations")
        .select("id,email,roles,status,note,expires_at,created_at,accepted_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as InviteRow[];
    },
  });

  const sendInvite = useMutation({
    mutationFn: async () => {
      const preset = PRESETS.find((p) => p.key === presetKey);
      if (!preset) throw new Error("Choose the access level to grant");
      return create({
        data: {
          email: email.trim(),
          roles: preset.roles as CreateRoles,
          presetKey: preset.key,
          note: note.trim() || null,
        },
      });
    },
    onSuccess: (res) => {
      setEmail("");
      setNote("");
      setLastLink(res.actionLink ? { email: res.email, link: res.actionLink } : null);
      toast.success(res.emailed ? `Invitation emailed to ${res.email}` : "Invitation created", {
        description: res.emailed
          ? "The link is single-use and expires in 14 days."
          : res.actionLink
            ? "Email delivery is not configured — copy the one-time link below."
            : (res.linkError ?? "Could not generate a signup link."),
      });
      qc.invalidateQueries({ queryKey: ["admin-invitations"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancelInvite = useMutation({
    mutationFn: async (id: string) => revoke({ data: { id } }),
    onSuccess: () => {
      toast.success("Invitation revoked");
      qc.invalidateQueries({ queryKey: ["admin-invitations"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card className="shadow-soft">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Mail className="h-4 w-4" /> Invite an admin user
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_16rem_auto] sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="invite-email">Email address</Label>
            <Input
              id="invite-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="new.admin@example.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Access level</Label>
            <Select value={presetKey} onValueChange={setPresetKey}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRESETS.map((p) => (
                  <SelectItem key={p.key} value={p.key}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => sendInvite.mutate()} disabled={sendInvite.isPending}>
            <Send className="mr-2 h-4 w-4" /> {sendInvite.isPending ? "Sending…" : "Send invite"}
          </Button>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="invite-note">Message (optional)</Label>
          <Textarea
            id="invite-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add context for the person you're inviting."
          />
        </div>

        {lastLink && (
          <div className="rounded-lg border bg-muted/40 p-3">
            <div className="text-sm font-medium">One-time signup link for {lastLink.email}</div>
            <div className="mt-2 flex gap-2">
              <Input readOnly value={lastLink.link} className="font-mono text-xs" />
              <Button
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(lastLink.link);
                  toast.success("Link copied");
                }}
              >
                <Copy className="mr-2 h-4 w-4" /> Copy
              </Button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Share it privately — it signs the recipient in once and grants the selected access.
            </p>
          </div>
        )}

        <div className="overflow-x-auto">
          {invitesQ.isLoading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading invitations…</p>
          ) : (invitesQ.data ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No invitations sent yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invitee</TableHead>
                  <TableHead>Access</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead className="w-28" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {(invitesQ.data ?? []).map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell>
                      <div className="font-medium">{inv.email}</div>
                      {inv.note && <div className="text-xs text-muted-foreground">{inv.note}</div>}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {inv.roles.map((r) => (
                          <Badge key={r} variant="outline" className="text-[11px]">
                            {ROLE_LABELS[r]}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={STATUS_VARIANT[inv.status] ?? "outline"}>{inv.status}</Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {new Date(inv.expires_at).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="text-right">
                      {inv.status === "pending" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={cancelInvite.isPending}
                          onClick={() => cancelInvite.mutate(inv.id)}
                        >
                          <Ban className="mr-1.5 h-3.5 w-3.5" /> Revoke
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

type CreateRoles = Parameters<typeof createAdminInvite>[0] extends { data: { roles: infer R } }
  ? R
  : never;
