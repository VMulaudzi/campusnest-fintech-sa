import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, unauthenticated } from "../supabase";

export default defineTool({
  name: "list_accommodations",
  title: "List residences",
  description:
    "List residences/accommodations visible to the signed-in user, with accreditation status and contact details. Useful for finding an accommodation_id.",
  inputSchema: {
    query: z.string().trim().min(1).nullable().describe("Optional name search."),
    limit: z.number().int().min(1).max(100).nullable().describe("Max rows to return (default 25)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ query, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return unauthenticated();
    const supabase = supabaseForUser(ctx);
    let builder = supabase
      .from("accommodations")
      .select("*")
      .order("name", { ascending: true })
      .limit(limit ?? 25);
    if (query) builder = builder.ilike("name", `%${query}%`);

    const { data, error } = await builder;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const text = (value: unknown) => (typeof value === "string" ? value : null);
    const rows = (data ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      return {
        id: text(r.id) ?? "",
        name: text(r.name) ?? "",
        city: text(r.city),
        province: text(r.province),
        address: text(r.address),
        accreditation_status: text(r.accreditation_status),
        contact_email: text(r.contact_email),
        contact_phone: text(r.contact_phone),
      };
    });
    return {
      content: [{ type: "text", text: JSON.stringify(rows, null, 2) }],
      structuredContent: { accommodations: rows },
    };
  },
});
