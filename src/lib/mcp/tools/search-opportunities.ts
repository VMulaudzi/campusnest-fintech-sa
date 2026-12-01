import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, unauthenticated } from "../supabase";
import { OPPORTUNITY_TYPE_VALUES } from "@/lib/nexus-fields";

export default defineTool({
  name: "search_opportunities",
  title: "Search Nexus opportunities",
  description:
    "Search active Grow-Link Nexus opportunities (bursaries, internships, learnerships, apprenticeships, work placements, graduate programmes, jobs, entrepreneurship) across every career field by keyword, type or province.",
  inputSchema: {
    query: z.string().trim().min(1).nullable().describe("Keyword matched against title and provider."),
    type: z
      .enum(OPPORTUNITY_TYPE_VALUES as [string, ...string[]])
      .nullable()
      .describe("Optional opportunity type filter."),
    province: z.string().trim().min(1).nullable().describe("Optional province filter."),
    limit: z.number().int().min(1).max(50).nullable().describe("Max rows to return (default 20)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ query, type, province, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return unauthenticated();
    const supabase = supabaseForUser(ctx);
    let builder = supabase
      .from("opportunities")
      .select("id,title,provider_org,type,sector,province,location,closes_at,application_url,description")
      .eq("is_active", true)
      .order("closes_at", { ascending: true, nullsFirst: false })
      .limit(limit ?? 20);
    if (query) builder = builder.or(`title.ilike.%${query}%,provider_org.ilike.%${query}%`);
    if (type) builder = builder.eq("type", type as never);
    if (province) builder = builder.ilike("province", province);

    const { data, error } = await builder;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data ?? [], null, 2) }],
      structuredContent: { opportunities: data ?? [] },
    };
  },
});
