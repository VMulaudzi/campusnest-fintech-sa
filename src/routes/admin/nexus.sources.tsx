import { createFileRoute } from "@tanstack/react-router";
import { OPPORTUNITY_TYPES } from "@/lib/nexus-fields";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { CrudTable, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { NexusAuditLog } from "@/components/nexus-audit-log";
import { repairApplyLinks, scrapeSource } from "@/lib/scraper.functions";
import { toast } from "sonner";
import { Loader2, RefreshCw, CheckCircle2, Trash2, ExternalLink, Inbox, Link2 } from "lucide-react";

export const Route = createFileRoute("/admin/nexus/sources")({
  head: () => ({
    meta: [
      { title: "Scrape sources — Grow-Link Nexus" },
      {
        name: "description",
        content: "Manage external bursary sources and review staged opportunity drafts.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type SourceRow = {
  id: string;
  name: string;
  url: string;
  default_type: string;
  is_active: boolean;
  last_scraped_at: string | null;
};

type DraftRow = {
  id: string;
  title: string;
  provider_org: string;
  type: string;
  sector: string | null;
  province: string | null;
  description: string | null;
  application_url: string | null;
  closes_at: string | null;
  created_at: string;
};

const TYPES = OPPORTUNITY_TYPES;

function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Scrape sources & drafts"
        description="Point Nexus at external bursary and opportunity sites. Everything it finds is staged as an inactive draft for your review before students see it."
      />
      <Sources />
      <RepairLinks />
      <Runs />
      <Drafts />
      <NexusAuditLog />
    </div>
  );
}

function Sources() {
  const scrape = useServerFn(scrapeSource);
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const runScrape = async (id: string, name: string) => {
    setBusy(id);
    try {
      const res = await scrape({ data: { sourceId: id } });
      toast.success(
        `${name}: found ${res.found}, staged ${res.created} new draft${res.created === 1 ? "" : "s"}`,
      );
      qc.invalidateQueries({ queryKey: ["table", "opportunity_sources"] });
      qc.invalidateQueries({ queryKey: ["nexus-drafts"] });
      qc.invalidateQueries({ queryKey: ["nexus-runs"] });
      qc.invalidateQueries({ queryKey: ["nexus-audit"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Scrape failed");
    } finally {
      setBusy(null);
    }
  };

  const fields: FieldDef[] = [
    { name: "name", label: "Source name", required: true, placeholder: "Zabursaries" },
    { name: "url", label: "URL", required: true, placeholder: "https://www.zabursaries.co.za/" },
    {
      name: "default_type",
      label: "Default type",
      type: "select",
      required: true,
      defaultValue: "bursary",
      options: TYPES,
    },
    { name: "notes", label: "Notes", type: "textarea" },
    { name: "is_active", label: "Active", type: "boolean", defaultValue: true },
  ];

  return (
    <CrudTable<SourceRow>
      table="opportunity_sources"
      title="Sources"
      fields={fields}
      searchPlaceholder="Search sources…"
      searchText={(r) => [r.name, r.url, r.default_type].filter(Boolean).join(" ")}
      filters={[
        {
          key: "is_active",
          label: "State",
          options: [
            { value: "yes", label: "Active" },
            { value: "no", label: "Paused" },
          ],
          match: (r, v) => (v === "yes" ? r.is_active : !r.is_active),
        },
      ]}
      columns={[
        { header: "Source", render: (r) => <span className="font-medium">{r.name}</span> },
        {
          header: "URL",
          render: (r) => (
            <a
              href={r.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline"
            >
              {r.url.replace(/^https?:\/\//, "").slice(0, 40)} <ExternalLink className="h-3 w-3" />
            </a>
          ),
        },
        {
          header: "Default type",
          render: (r) => <Badge variant="secondary">{r.default_type.replace(/_/g, " ")}</Badge>,
        },
        {
          header: "Last scraped",
          render: (r) => (
            <span className="text-xs text-muted-foreground">
              {r.last_scraped_at ? new Date(r.last_scraped_at).toLocaleString() : "Never"}
            </span>
          ),
        },
        {
          header: "State",
          render: (r) =>
            r.is_active ? <Badge>Active</Badge> : <Badge variant="outline">Paused</Badge>,
        },
      ]}
      rowActions={(r) => (
        <Button
          variant="ghost"
          size="icon"
          title="Scrape now"
          disabled={busy === r.id}
          onClick={() => runScrape(r.id, r.name)}
        >
          {busy === r.id ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4 text-primary" />
          )}
        </Button>
      )}
    />
  );
}

function RepairLinks() {
  const repair = useServerFn(repairApplyLinks);
  const qc = useQueryClient();
  const [state, setState] = useState<{ running: boolean; checked: number; fixed: number } | null>(
    null,
  );

  const run = async () => {
    setState({ running: true, checked: 0, fixed: 0 });
    let cursor: string | null = null;
    let checked = 0;
    let fixed = 0;
    try {
      for (let i = 0; i < 100; i++) {
        const res: { checked: number; fixed: number; nextCursor: string | null } = await repair({
          data: { cursor },
        });
        checked += res.checked;
        fixed += res.fixed;
        setState({ running: true, checked, fixed });
        if (!res.nextCursor) break;
        cursor = res.nextCursor;
      }
      toast.success(
        `Checked ${checked} listings with a general link; ${fixed} now open their own page.`,
      );
      qc.invalidateQueries({ queryKey: ["nexus-drafts"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not repair links");
    } finally {
      setState({ running: false, checked, fixed });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Link2 className="h-4 w-4" /> Precise Apply links
        </CardTitle>
        <CardDescription>
          Finds listings whose Apply button opens a website's home or search page and replaces it
          with the listing's own page. Listings that can't be matched confidently keep a "Find it on
          …" button instead of a wrong page.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3">
        <Button onClick={run} disabled={state?.running}>
          {state?.running ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Link2 className="mr-2 h-4 w-4" />
          )}
          Fix Apply links
        </Button>
        {state && (
          <span className="text-sm text-muted-foreground">
            {state.running ? "Working… " : ""}Checked {state.checked}, fixed {state.fixed}
          </span>
        )}
      </CardContent>
    </Card>
  );
}

function Runs() {
  const { data, isLoading } = useQuery({
    queryKey: ["nexus-runs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("opportunity_scrape_runs")
        .select(
          "id, status, found_count, created_count, error, started_at, finished_at, opportunity_sources(name)",
        )
        .order("started_at", { ascending: false })
        .limit(8);
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="font-serif text-lg">Recent scrape runs</CardTitle>
        <CardDescription>The last eight runs, with counts and any failure reason.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : (data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No runs yet.</p>
        ) : (
          (data ?? []).map((r) => {
            const row = r as unknown as {
              id: string;
              status: string;
              found_count: number;
              created_count: number;
              error: string | null;
              started_at: string;
              opportunity_sources: { name: string } | null;
            };
            return (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
              >
                <div className="min-w-0">
                  <span className="font-medium">{row.opportunity_sources?.name ?? "Source"}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {new Date(row.started_at).toLocaleString()}
                  </span>
                  {row.error ? <div className="text-xs text-destructive">{row.error}</div> : null}
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-muted-foreground">
                    found {row.found_count} · staged {row.created_count}
                  </span>
                  <Badge
                    variant={
                      row.status === "failed"
                        ? "destructive"
                        : row.status === "completed"
                          ? "default"
                          : "outline"
                    }
                  >
                    {row.status}
                  </Badge>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

function Drafts() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["nexus-drafts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("opportunities")
        .select(
          "id, title, provider_org, type, sector, province, description, application_url, closes_at, created_at",
        )
        .eq("is_active", false)
        .eq("source", "ai_curated")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as DraftRow[];
    },
  });

  const publish = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("opportunities")
        .update({ is_active: true })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Published to students");
      qc.invalidateQueries({ queryKey: ["nexus-drafts"] });
      qc.invalidateQueries({ queryKey: ["nexus-audit"] });
      qc.invalidateQueries({ queryKey: ["table", "opportunities"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const discard = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("opportunities").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Draft discarded");
      qc.invalidateQueries({ queryKey: ["nexus-drafts"] });
      qc.invalidateQueries({ queryKey: ["nexus-audit"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="font-serif text-lg">
          Staged drafts{" "}
          {data?.length ? (
            <Badge variant="secondary" className="ml-2">
              {data.length}
            </Badge>
          ) : null}
        </CardTitle>
        <CardDescription>
          Automatically extracted listings awaiting review. Publish to make them visible and
          matchable for students.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : error ? (
          <p className="text-sm text-destructive">
            {error instanceof Error ? error.message : "Could not load drafts"}
          </p>
        ) : (data ?? []).length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
            <Inbox className="h-7 w-7 text-muted-foreground" />
            No drafts pending review.
          </div>
        ) : (
          (data ?? []).map((d) => (
            <div key={d.id} className="rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{d.title}</span>
                    <Badge variant="secondary">{d.type.replace(/_/g, " ")}</Badge>
                    {d.closes_at ? <Badge variant="outline">Closes {d.closes_at}</Badge> : null}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {d.provider_org}
                    {d.sector ? ` · ${d.sector}` : ""}
                    {d.province ? ` · ${d.province}` : ""}
                  </div>
                  {d.description ? (
                    <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">
                      {d.description}
                    </p>
                  ) : null}
                  {d.application_url ? (
                    <a
                      href={d.application_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline"
                    >
                      Application link <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={publish.isPending}
                    onClick={() => publish.mutate(d.id)}
                  >
                    <CheckCircle2 className="mr-1 h-4 w-4" /> Publish
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={discard.isPending}
                    onClick={() => discard.mutate(d.id)}
                  >
                    <Trash2 className="mr-1 h-4 w-4" /> Discard
                  </Button>
                </div>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
