import { supabase } from "@/integrations/supabase/client";

/**
 * Detailed diagnostics for PDF generation / download.
 * Logging must never break the user's download, so every failure here is swallowed.
 */

export type PdfLogAction = "preview" | "download" | "upload" | "email";
export type PdfLogStage = "load" | "render" | "save" | "upload" | "unknown";

export type PdfLogEntry = {
  reportType: string;
  reportLabel?: string | null;
  action: PdfLogAction;
  status: "success" | "failure";
  stage?: PdfLogStage | null;
  targetId?: string | null;
  targetLabel?: string | null;
  errorMessage?: string | null;
  durationMs?: number | null;
  itemCount?: number | null;
  missingAssets?: string[] | null;
  context?: Record<string, unknown>;
};

export async function logPdfEvent(entry: PdfLogEntry): Promise<void> {
  try {
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user) return; // RLS only accepts rows owned by the signed-in user
    const missing = entry.missingAssets ?? [];
    await supabase.from("pdf_report_logs").insert({
      user_id: user.id,
      user_email: user.email ?? null,
      report_type: entry.reportType,
      report_label: entry.reportLabel ?? null,
      target_id: entry.targetId ?? null,
      target_label: entry.targetLabel ?? null,
      action: entry.action,
      status: entry.status,
      stage: entry.stage ?? null,
      error_message: entry.errorMessage ? String(entry.errorMessage).slice(0, 2000) : null,
      duration_ms: entry.durationMs ?? null,
      item_count: entry.itemCount ?? null,
      missing_photo_count: missing.length,
      missing_assets: missing,
      context: JSON.parse(JSON.stringify(entry.context ?? {})),
      user_agent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 500) : null,
    });
  } catch {
    /* diagnostics only */
  }
}

/** Marks the stage a thrown error happened in, so the log can pinpoint it. */
export class PdfStageError extends Error {
  stage: PdfLogStage;
  constructor(stage: PdfLogStage, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.stage = stage;
    this.name = "PdfStageError";
  }
}

export async function pdfStage<T>(stage: PdfLogStage, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw new PdfStageError(stage, e);
  }
}

export function stageOf(e: unknown): PdfLogStage {
  return e instanceof PdfStageError ? e.stage : "unknown";
}
