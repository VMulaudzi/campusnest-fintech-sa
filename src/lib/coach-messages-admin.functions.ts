import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";

type RoleChecker = {
  rpc: (
    fn: "has_role",
    args: { _user_id: string; _role: "super_admin" },
  ) => PromiseLike<{ data: unknown }>;
};

async function assertAdmin(supabase: RoleChecker, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" });
  if (!data) throw new Error("Only super admins can view coach message debugging data.");
}

export type CoachUserSummary = {
  user_id: string;
  email: string | null;
  full_name: string | null;
  conversations: number;
  messages: number;
  errors: number;
  permission_errors: number;
  last_activity: string | null;
};

export type CoachMessageRow = {
  id: string;
  conversation_id: string;
  conversation_title: string | null;
  role: string;
  content: string;
  created_at: string;
  /** Reconstructed request payload for the model call that this message belongs to. */
  request_payload: Record<string, string | number | null>;
  error_status: "ok" | "failed" | "permission_denied" | "no_reply";
  error_message: string | null;
  error_code: string | null;
};

export const getCoachMessageDebug = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { userId?: string | null }) => ({
    userId: data?.userId ? String(data.userId) : null,
  }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAdmin(supabase, userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [convRes, msgRes, errRes, profileRes] = await Promise.all([
      supabaseAdmin
        .from("coach_conversations")
        .select("id, user_id, title, created_at")
        .order("created_at", { ascending: false })
        .limit(2000),
      supabaseAdmin
        .from("coach_messages")
        .select("id, user_id, conversation_id, role, content, created_at")
        .order("created_at", { ascending: false })
        .limit(3000),
      supabaseAdmin
        .from("coach_error_log")
        .select(
          "id, user_id, conversation_id, stage, error_message, error_code, is_permission_error, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(2000),
      supabaseAdmin.from("profiles").select("id, email, full_name").limit(5000),
    ]);

    const conversations = convRes.data ?? [];
    const allMessages = msgRes.data ?? [];
    const errors = errRes.data ?? [];
    const profiles = profileRes.data ?? [];

    const profileById = new Map(profiles.map((p) => [p.id, p]));
    const convById = new Map(conversations.map((c) => [c.id, c]));

    // Per-user rollup
    const summaries = new Map<string, CoachUserSummary>();
    const ensure = (uid: string): CoachUserSummary => {
      let row = summaries.get(uid);
      if (!row) {
        const p = profileById.get(uid);
        row = {
          user_id: uid,
          email: p?.email ?? null,
          full_name: p?.full_name ?? null,
          conversations: 0,
          messages: 0,
          errors: 0,
          permission_errors: 0,
          last_activity: null,
        };
        summaries.set(uid, row);
      }
      return row;
    };
    const touch = (row: CoachUserSummary, ts: string) => {
      if (!row.last_activity || ts > row.last_activity) row.last_activity = ts;
    };

    for (const c of conversations) {
      const row = ensure(c.user_id);
      row.conversations += 1;
      touch(row, c.created_at);
    }
    for (const m of allMessages) {
      const row = ensure(m.user_id);
      row.messages += 1;
      touch(row, m.created_at);
    }
    for (const e of errors) {
      if (!e.user_id) continue;
      const row = ensure(e.user_id);
      row.errors += 1;
      if (e.is_permission_error) row.permission_errors += 1;
      touch(row, e.created_at);
    }

    const users = [...summaries.values()].sort((a, b) =>
      (b.last_activity ?? "").localeCompare(a.last_activity ?? ""),
    );

    const scoped = data.userId
      ? allMessages.filter((m) => m.user_id === data.userId)
      : allMessages.slice(0, 300);

    // Correlate each user turn with the error log entries logged in a 2 minute window.
    const messages: CoachMessageRow[] = scoped.map((m) => {
      const conv = convById.get(m.conversation_id);
      const ts = new Date(m.created_at).getTime();
      const related = errors.find(
        (e) =>
          e.user_id === m.user_id &&
          (e.conversation_id === m.conversation_id || e.conversation_id === null) &&
          Math.abs(new Date(e.created_at).getTime() - ts) <= 120_000,
      );
      const hasReply =
        m.role !== "user" ||
        allMessages.some(
          (r) =>
            r.conversation_id === m.conversation_id &&
            r.role === "assistant" &&
            new Date(r.created_at).getTime() >= ts,
        );

      let status: CoachMessageRow["error_status"] = "ok";
      if (related?.is_permission_error) status = "permission_denied";
      else if (related) status = "failed";
      else if (!hasReply) status = "no_reply";

      return {
        id: m.id,
        conversation_id: m.conversation_id,
        conversation_title: conv?.title ?? null,
        role: m.role,
        content: m.content,
        created_at: m.created_at,
        request_payload: {
          conversation_id: m.conversation_id,
          user_id: m.user_id,
          role: m.role,
          content: m.content,
          content_length: m.content?.length ?? 0,
          sent_at: m.created_at,
        },
        error_status: status,
        error_message: related?.error_message ?? null,
        error_code: related?.error_code ?? related?.stage ?? null,
      };
    });

    return { users, messages };
  });
