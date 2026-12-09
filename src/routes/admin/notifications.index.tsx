import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CheckCheck,
  Check,
  Search,
  Settings,
  Bell,
  Inbox,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  Columns3,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { downloadCSV } from "@/lib/table-export";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/admin/notifications/")({
  component: NotificationCenter,
});

type Notification = {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  event_type: string;
  category: string;
  read_at: string | null;
  created_at: string;
};

const EVENT_LABELS: Record<string, string> = {
  submitted: "Submitted",
  under_review: "Under review",
  verdict: "Verdict",
  auto_reject: "Auto-reject",
  remediation_opened: "Remediation opened",
  resubmission_requested: "Resubmission",
};

type ColKey = "date" | "category" | "event" | "title" | "body" | "status" | "read_at" | "link";
const ALL_COLUMNS: { key: ColKey; header: string; value: (n: Notification) => string }[] = [
  { key: "date", header: "Date", value: (n) => new Date(n.created_at).toISOString() },
  { key: "category", header: "Category", value: (n) => n.category },
  { key: "event", header: "Event", value: (n) => EVENT_LABELS[n.event_type] ?? n.event_type },
  { key: "title", header: "Title", value: (n) => n.title },
  { key: "body", header: "Body", value: (n) => n.body ?? "" },
  { key: "status", header: "Status", value: (n) => (n.read_at ? "read" : "unread") },
  {
    key: "read_at",
    header: "Read at",
    value: (n) => (n.read_at ? new Date(n.read_at).toISOString() : ""),
  },
  { key: "link", header: "Link", value: (n) => n.link ?? "" },
];
const DEFAULT_COLS: ColKey[] = ALL_COLUMNS.map((c) => c.key);

function NotificationCenter() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "unread" | "read">("all");
  const [eventType, setEventType] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [exportCols, setExportCols] = useState<ColKey[]>(DEFAULT_COLS);
  const toggleCol = (k: ColKey) =>
    setExportCols((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ["notifications-full"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id,title,body,link,event_type,category,read_at,created_at")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as Notification[];
    },
  });

  const eventTypes = useMemo(
    () => Array.from(new Set(notifications.map((n) => n.event_type))).sort(),
    [notifications],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((n) => {
      if (status === "unread" && n.read_at) return false;
      if (status === "read" && !n.read_at) return false;
      if (eventType !== "all" && n.event_type !== eventType) return false;
      if (q) {
        const hay = `${n.title} ${n.body ?? ""} ${n.event_type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notifications, search, status, eventType]);

  const unreadCount = notifications.filter((n) => !n.read_at).length;
  const filteredUnread = filtered.filter((n) => !n.read_at);

  useEffect(() => {
    setPage(1);
  }, [search, status, eventType, pageSize]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const pageRows = filtered.slice(pageStart, pageStart + pageSize);

  const exportCsv = () => {
    if (filtered.length === 0 || exportCols.length === 0) return;
    const cols = ALL_COLUMNS.filter((c) => exportCols.includes(c.key)).map(({ header, value }) => ({
      header,
      value,
    }));
    downloadCSV("notifications", filtered, cols);
    toast.success(`Exported ${filtered.length} notification${filtered.length === 1 ? "" : "s"}`);
  };

  const markOne = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notifications-full"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markMany = useMutation({
    mutationFn: async (ids: string[]) => {
      if (ids.length === 0) return;
      const { error } = await supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .in("id", ids)
        .is("read_at", null);
      if (error) throw error;
    },
    onSuccess: (_d, ids) => {
      qc.invalidateQueries({ queryKey: ["notifications-full"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
      toast.success(`${ids.length} notification${ids.length === 1 ? "" : "s"} marked as read`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="Notification center"
        description="Search, filter, and manage every notification you've received."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/admin/notifications/preferences">
                <Settings className="mr-2 h-4 w-4" /> Preferences
              </Link>
            </Button>
            <div className="flex items-center">
              <Button
                variant="outline"
                onClick={exportCsv}
                disabled={filtered.length === 0 || exportCols.length === 0}
                className="rounded-r-none border-r-0"
              >
                <FileSpreadsheet className="mr-2 h-4 w-4" /> Export CSV
              </Button>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="rounded-l-none"
                    aria-label="Choose columns"
                  >
                    <Columns3 className="h-4 w-4" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-56">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-medium">Columns</span>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-xs"
                        onClick={() => setExportCols(DEFAULT_COLS)}
                      >
                        All
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-xs"
                        onClick={() => setExportCols([])}
                      >
                        None
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {ALL_COLUMNS.map((c) => (
                      <div key={c.key} className="flex items-center gap-2">
                        <Checkbox
                          id={`col-${c.key}`}
                          checked={exportCols.includes(c.key)}
                          onCheckedChange={() => toggleCol(c.key)}
                        />
                        <Label
                          htmlFor={`col-${c.key}`}
                          className="cursor-pointer text-sm font-normal"
                        >
                          {c.header}
                        </Label>
                      </div>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <Button
              onClick={() => markMany.mutate(filteredUnread.map((n) => n.id))}
              disabled={filteredUnread.length === 0 || markMany.isPending}
            >
              <CheckCheck className="mr-2 h-4 w-4" />
              Mark {filtered.length !== notifications.length ? "filtered" : "all"} as read
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title or body…"
            className="pl-8"
          />
        </div>
        <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
          <SelectTrigger className="w-[140px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            <SelectItem value="unread">Unread</SelectItem>
            <SelectItem value="read">Read</SelectItem>
          </SelectContent>
        </Select>
        <Select value={eventType} onValueChange={setEventType}>
          <SelectTrigger className="w-[200px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All event types</SelectItem>
            {eventTypes.map((t) => (
              <SelectItem key={t} value={t}>
                {EVENT_LABELS[t] ?? t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Badge variant="secondary" className="ml-auto">
          {unreadCount} unread · {notifications.length} total
        </Badge>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Loading…</div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-12 text-center text-muted-foreground">
              <Inbox className="h-8 w-8" />
              <div className="text-sm">No notifications match your filters.</div>
            </div>
          ) : (
            <ul className="divide-y">
              {pageRows.map((n) => {
                const unread = !n.read_at;
                const inner = (
                  <div className={`flex items-start gap-3 p-4 ${unread ? "bg-muted/40" : ""}`}>
                    <div className="mt-1.5 h-2 w-2 shrink-0">
                      {unread && <span className="block h-2 w-2 rounded-full bg-primary" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{n.title}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {EVENT_LABELS[n.event_type] ?? n.event_type}
                        </Badge>
                      </div>
                      {n.body && <p className="mt-1 text-sm text-muted-foreground">{n.body}</p>}
                      <div className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground">
                        {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                      </div>
                    </div>
                    {unread && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          markOne.mutate(n.id);
                        }}
                        aria-label="Mark as read"
                      >
                        <Check className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                );
                return (
                  <li key={n.id}>
                    {n.link ? (
                      <button
                        type="button"
                        className="block w-full text-left hover:bg-accent/40"
                        onClick={() => {
                          if (unread) markOne.mutate(n.id);
                          navigate({ to: n.link! });
                        }}
                      >
                        {inner}
                      </button>
                    ) : (
                      inner
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <div>
            Showing {pageStart + 1}–{Math.min(pageStart + pageSize, filtered.length)} of{" "}
            {filtered.length}
          </div>
          <div className="flex items-center gap-2">
            <span>Rows per page</span>
            <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
              <SelectTrigger className="h-8 w-[80px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 25, 50, 100].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="tabular-nums">
              Page {currentPage} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {notifications.length === 0 && !isLoading && (
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Bell className="h-4 w-4" /> You have no notifications yet.
        </div>
      )}
    </div>
  );
}
