import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
import { ROLE_LABELS, type AppRole } from "@/lib/rbac";
import { History, Download, Search } from "lucide-react";
import { saveBlob } from "@/lib/download";

type AuditRow = {
  id: string;
  invitation_id: string | null;
  invitee_email: string;
  roles: AppRole[];
  action: string;
  summary: string;
  actor_email: string | null;
  created_at: string;
};

const ACTION_VARIANT: Record<string, "secondary" | "outline" | "destructive"> = {
  sent: "outline",
  accepted: "secondary",
  revoked: "destructive",
  edited: "outline",
};

function toCsv(rows: AuditRow[]) {
  const head = ["When", "Action", "Invitee", "Roles", "Performed by", "Details"];
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = rows.map((r) =>
    [
      new Date(r.created_at).toISOString(),
      r.action,
      r.invitee_email,
      (r.roles ?? []).join(" | "),
      r.actor_email ?? "system",
      r.summary,
    ]
      .map((v) => esc(String(v ?? "")))
      .join(","),
  );
  return [head.map(esc).join(","), ...lines].join("\n");
}

/** Super-admin audit trail of every admin invitation event, with CSV export. */
export function AdminInvitationAuditCard() {
  const [q, setQ] = useState("");
  const [action, setAction] = useState<string>("all");

  const auditQ = useQuery({
    queryKey: ["admin-invitation-audit"],
    queryFn: async (): Promise<AuditRow[]> => {
      const { data, error } = await supabase
        .from("admin_invitation_audit")
        .select("id,invitation_id,invitee_email,roles,action,summary,actor_email,created_at")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as AuditRow[];
    },
  });

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (auditQ.data ?? []).filter((r) => {
      if (action !== "all" && r.action !== action) return false;
      if (!needle) return true;
      return (
        r.invitee_email.toLowerCase().includes(needle) ||
        (r.actor_email ?? "").toLowerCase().includes(needle) ||
        r.summary.toLowerCase().includes(needle)
      );
    });
  }, [auditQ.data, q, action]);

  const exportCsv = () => {
    const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
    saveBlob(blob, `admin-invitation-audit-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <Card className="shadow-soft">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <History className="h-4 w-4" /> Invitation audit log
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-center">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search invitee, admin or details"
            />
          </div>
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All events</SelectItem>
              <SelectItem value="sent">Sent</SelectItem>
              <SelectItem value="accepted">Accepted</SelectItem>
              <SelectItem value="revoked">Revoked</SelectItem>
              <SelectItem value="edited">Edited</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
            <Download className="mr-2 h-4 w-4" /> Export CSV
          </Button>
        </div>

        <div className="overflow-x-auto">
          {auditQ.isLoading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading audit trail…</p>
          ) : rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No invitation activity recorded yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead>Invitee</TableHead>
                  <TableHead>Roles</TableHead>
                  <TableHead>Performed by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                      {new Date(r.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <Badge variant={ACTION_VARIANT[r.action] ?? "outline"}>{r.action}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{r.invitee_email}</div>
                      <div className="text-xs text-muted-foreground">{r.summary}</div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {(r.roles ?? []).map((role) => (
                          <Badge key={role} variant="outline" className="text-[11px]">
                            {ROLE_LABELS[role] ?? role}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {r.actor_email ?? "system"}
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
