import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";

export type ResidenceStats = {
  accommodations: number;
  rooms: number;
  capacity: number;
  activeAllocations: number;
  occupancyRate: number;
  maintenanceTotal: number;
  maintenanceOpen: number;
  avgDaysToClose: number | null;
  oldestOpenDays: number | null;
  byCategory: Array<{ category: string; total: number; open: number }>;
};

const days = (from: string, to: string) =>
  Math.max(0, (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000);

/** Occupancy + maintenance responsiveness analysis for the residences the caller owns. */
export const getResidenceInsights = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { from?: string; to?: string } | undefined) => ({
    from: data?.from || undefined,
    to: data?.to || undefined,
  }))
  .handler(
    async ({
      context,
      data,
    }): Promise<{
      stats: ResidenceStats;
      analysis: string;
      range: { from: string | null; to: string | null };
    }> => {
      const range = { from: data.from ?? null, to: data.to ?? null };
      const supabase = context.supabase;

      const { data: accs, error: accErr } = await supabase
        .from("accommodations")
        .select("id, name")
        .eq("owner_user_id", context.userId);
      if (accErr) throw accErr;
      const accIds = (accs ?? []).map((a) => a.id);

      const empty: ResidenceStats = {
        accommodations: 0,
        rooms: 0,
        capacity: 0,
        activeAllocations: 0,
        occupancyRate: 0,
        maintenanceTotal: 0,
        maintenanceOpen: 0,
        avgDaysToClose: null,
        oldestOpenDays: null,
        byCategory: [],
      };
      if (accIds.length === 0) {
        return {
          stats: empty,
          analysis: "No residences are linked to your account yet, so there is nothing to analyse.",
          range,
        };
      }

      const [roomsRes, allocRes, maintRes] = await Promise.all([
        supabase
          .from("rooms")
          .select("id, capacity, accommodation_id")
          .in("accommodation_id", accIds),
        supabase
          .from("allocations")
          .select("id, status, room_id")
          .in("status", ["active", "pending"]),
        (() => {
          let q = supabase
            .from("maintenance_requests")
            .select("id, status, category, created_at, completed_at, accommodation_id")
            .in("accommodation_id", accIds);
          if (data.from) q = q.gte("created_at", `${data.from}T00:00:00.000Z`);
          if (data.to) q = q.lte("created_at", `${data.to}T23:59:59.999Z`);
          return q;
        })(),
      ]);
      if (roomsRes.error) throw roomsRes.error;
      if (maintRes.error) throw maintRes.error;

      const rooms = roomsRes.data ?? [];
      const roomIds = new Set(rooms.map((r) => r.id));
      const capacity = rooms.reduce((s, r) => s + Number(r.capacity ?? 1), 0);
      const active = (allocRes.data ?? []).filter(
        (a) => a.status === "active" && roomIds.has(a.room_id as string),
      );

      const maint = maintRes.data ?? [];
      const closed = maint.filter((m) => m.completed_at);
      const open = maint.filter(
        (m) => !m.completed_at && m.status !== "completed" && m.status !== "cancelled",
      );
      const now = new Date().toISOString();
      const byCategoryMap = new Map<string, { total: number; open: number }>();
      for (const m of maint) {
        const key = String(m.category ?? "other");
        const cur = byCategoryMap.get(key) ?? { total: 0, open: 0 };
        cur.total += 1;
        if (!m.completed_at) cur.open += 1;
        byCategoryMap.set(key, cur);
      }

      const stats: ResidenceStats = {
        accommodations: accIds.length,
        rooms: rooms.length,
        capacity,
        activeAllocations: active.length,
        occupancyRate: capacity > 0 ? Math.round((active.length / capacity) * 1000) / 10 : 0,
        maintenanceTotal: maint.length,
        maintenanceOpen: open.length,
        avgDaysToClose: closed.length
          ? Math.round(
              (closed.reduce(
                (s, m) => s + days(m.created_at as string, m.completed_at as string),
                0,
              ) /
                closed.length) *
                10,
            ) / 10
          : null,
        oldestOpenDays: open.length
          ? Math.round(Math.max(...open.map((m) => days(m.created_at as string, now))) * 10) / 10
          : null,
        byCategory: [...byCategoryMap.entries()]
          .map(([category, v]) => ({ category, ...v }))
          .sort((a, b) => b.total - a.total),
      };

      const key = process.env["LOVABLE_API_KEY"];
      if (!key)
        return {
          stats,
          analysis: "Analysis is unavailable — the analysis key is not configured.",
          range,
        };

      const prompt = [
        "You are an operations analyst for South African student accommodation.",
        "Analyse the JSON metrics below for a residence portfolio.",
        "Return short markdown-free plain text with these sections, each on its own line prefixed by the heading:",
        "OCCUPANCY: one or two sentences.",
        "MAINTENANCE: response times and problem categories, one or two sentences.",
        "RISKS: up to three bullet lines starting with '- '.",
        "ACTIONS: up to three bullet lines starting with '- ', each concrete and doable this week.",
        "Be concise (max 180 words total). Use the actual numbers.",
        data.from || data.to
          ? `Maintenance metrics cover ${data.from ?? "the earliest record"} to ${data.to ?? "today"}.`
          : "",
        JSON.stringify(stats),
      ].join("\n");

      try {
        // TODO(bedrock-streaming): this analysis streams SSE deltas from the gateway;
        // the Bedrock adapter cannot stream, so this path stays on the gateway for now.
        const res = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Lovable-API-Key": key,
            "X-Lovable-AIG-SDK": "fetch",
          },
          body: JSON.stringify({
            model: "openai/gpt-5.6-sol",
            input: prompt,
            stream: true,
            reasoning: { effort: "low", summary: "auto" },
          }),
        });
        if (res.status === 429)
          return {
            stats,
            analysis: "Analysis is rate limited right now — please try again shortly.",
            range,
          };
        if (res.status === 402)
          return {
            stats,
            analysis: "Analysis credits are exhausted. Top up credits to run the analysis.",
            range,
          };
        if (!res.ok || !res.body)
          return { stats, analysis: `Analysis failed (${res.status}).`, range };

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let text = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const evt = JSON.parse(payload);
              if (evt.type === "response.output_text.delta" && typeof evt.delta === "string")
                text += evt.delta;
            } catch {
              /* partial event */
            }
          }
        }
        return {
          stats,
          analysis: text.trim() || "The service returned no analysis text. Try again.",
          range,
        };
      } catch (e) {
        return { stats, analysis: `Analysis failed: ${(e as Error).message}`, range };
      }
    },
  );
