import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Plus, RefreshCw } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import {
  getLoadLog,
  isPermissionProblem,
  recordLoad,
  subscribeLoadLog,
  type LoadLogEntry,
} from "@/lib/institution-load-log";

export type Institution = { id: string; name: string };

/**
 * Shared list of institutions — reused by every picker so a newly added one appears everywhere.
 * Retries automatically (including when the list comes back empty) and records every attempt
 * so the portal can show exactly what the database returned.
 */
export function useInstitutions() {
  return useQuery({
    queryKey: ["institutions-shared"],
    retry: 3,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
    queryFn: async () => {
      const started = Date.now();
      const { data, error } = await supabase.from("universities").select("id, name").order("name");
      const rows = data?.length ?? 0;
      recordLoad({
        at: new Date().toISOString(),
        table: "universities",
        outcome: error ? "error" : rows === 0 ? "empty" : "ok",
        rows,
        ms: Date.now() - started,
        code: error?.code ?? null,
        message: error?.message ?? null,
        hint: (error as { hint?: string } | null)?.hint ?? null,
      });
      if (error) throw new Error(error.message);
      if (rows === 0) throw new Error("The institutions list came back empty.");
      return (data ?? []) as Institution[];
    },
  });
}

/** Live view of the institution-loading log. */
export function useInstitutionLoadLog(): LoadLogEntry[] {
  return useSyncExternalStore(subscribeLoadLog, getLoadLog, getLoadLog);
}

/**
 * Status line + error banner shown under any institution picker: what the last read returned,
 * a manual retry, and a link to the verification steps when access looks blocked.
 */
export function InstitutionLoadStatus({
  isFetching,
  onRetry,
  showLog = false,
}: {
  isFetching?: boolean;
  onRetry?: () => void;
  showLog?: boolean;
}) {
  const log = useInstitutionLoadLog();
  const last = log[0];
  if (!last || (last.outcome === "ok" && !showLog)) return null;
  const blocked = isPermissionProblem(last) || last.outcome === "empty";

  return (
    <div className="mt-2 space-y-2 text-xs">
      {last.outcome !== "ok" && (
        <div className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-destructive">
          <p className="flex items-start gap-2 font-medium">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {last.outcome === "empty"
              ? "No institutions came back from the database."
              : "The institutions list could not be loaded."}
          </p>
          {blocked && (
            <p className="text-destructive/90">
              This usually means signed-in users have lost read access to the institutions table.{" "}
              <Link to="/admin/access-check" className="underline underline-offset-2">
                Run the access check
              </Link>{" "}
              to see which tables pass or fail, and how to fix them.
            </p>
          )}
          {onRetry && (
            <div>
              <Button type="button" size="sm" variant="outline" onClick={onRetry} disabled={isFetching}>
                <RefreshCw className={`mr-1.5 h-3 w-3 ${isFetching ? "animate-spin" : ""}`} aria-hidden="true" />
                {isFetching ? "Trying…" : "Try again"}
              </Button>
            </div>
          )}
        </div>
      )}

      <p className="text-muted-foreground">
        Last check {new Date(last.at).toLocaleTimeString("en-ZA")} · table “{last.table}” ·{" "}
        {last.outcome === "error"
          ? `failed${last.code ? ` (${last.code})` : ""}: ${last.message ?? "unknown reason"}`
          : `${last.rows} institution${last.rows === 1 ? "" : "s"} returned`}{" "}
        · {last.ms}ms
      </p>

      {showLog && log.length > 1 && (
        <ul className="space-y-0.5 text-muted-foreground">
          {log.slice(1, 6).map((e, i) => (
            <li key={i}>
              {new Date(e.at).toLocaleTimeString("en-ZA")} — {e.table}: {e.outcome} ({e.rows} rows, {e.ms}ms)
              {e.message ? ` — ${e.message}` : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Inline "my institution isn't listed" form. The database helper reuses an existing
 * case-insensitive match and otherwise stores the new institution flagged unverified
 * for admin review, so users are never blocked by a missing entry.
 */
export function AddInstitutionInline({
  onCreated,
  label = "Can’t find your institution?",
  className,
}: {
  onCreated: (id: string, name: string) => void | Promise<void>;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [province, setProvince] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 3) {
      return toast.error("Enter the full name of the institution (at least 3 characters).");
    }
    setSaving(true);
    const { data, error } = await supabase.rpc("request_new_institution", {
      _name: trimmed,
      _province: province.trim() || undefined,
      _institution_type: "university",
    });
    setSaving(false);
    if (error || !data) {
      return toast.error("We couldn’t add that institution", {
        description: error?.message ?? "Please try again.",
      });
    }
    await onCreated(data as string, trimmed);
    setOpen(false);
    setName("");
    setProvince("");
    toast.success(`${trimmed} added`, {
      description: "It’s pending verification by our team, but you can carry on.",
    });
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary underline underline-offset-2 ${className ?? ""}`}
      >
        <Plus className="h-3 w-3" aria-hidden="true" />
        {label} Add it here
      </button>
    );
  }

  return (
    <div className={`mt-2 space-y-2 rounded-md border border-border bg-muted/40 p-3 ${className ?? ""}`}>
      <div className="space-y-1">
        <Label htmlFor="new-institution-name" className="text-xs">
          Institution name
        </Label>
        <Input
          id="new-institution-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Boston City Campus"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="new-institution-province" className="text-xs">
          Province <span className="text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id="new-institution-province"
          value={province}
          onChange={(e) => setProvince(e.target.value)}
          placeholder="e.g. Gauteng"
        />
      </div>
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={save} disabled={saving}>
          {saving ? "Adding…" : "Add institution"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        New institutions are saved as unverified until our team confirms them.
      </p>
    </div>
  );
}

/** Institution dropdown with built-in "add your own" fallback. */
export function InstitutionSelect({
  value,
  onChange,
  options,
  onCreated,
  placeholder = "Select institution",
  disabled,
  triggerId,
  allowAdd = true,
}: {
  value: string;
  onChange: (id: string) => void;
  options: Institution[];
  onCreated?: () => void | Promise<void>;
  placeholder?: string;
  disabled?: boolean;
  triggerId?: string;
  allowAdd?: boolean;
}) {
  const institutions = useInstitutions();
  // Keep the shared list warm so the status line always reflects a real read.
  useEffect(() => {
    if (options.length === 0 && !institutions.isFetching) institutions.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.length]);

  return (
    <div>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={triggerId}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <InstitutionLoadStatus
        isFetching={institutions.isFetching}
        onRetry={() => {
          void institutions.refetch();
        }}
      />
      {allowAdd && (
        <AddInstitutionInline
          onCreated={async (id) => {
            await onCreated?.();
            onChange(id);
          }}
        />
      )}
    </div>
  );
}
