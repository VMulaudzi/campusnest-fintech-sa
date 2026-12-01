import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, unauthenticated } from "../supabase";

export default defineTool({
  name: "list_housing_applications",
  title: "List housing applications",
  description:
    "List accommodation applications visible to the signed-in user, newest first. Optionally filter by status or academic year.",
  inputSchema: {
    status: z.string().trim().min(1).nullable().describe("Optional application status filter."),
    academic_year: z.number().int().min(2000).max(2100).nullable().describe("Optional academic year filter."),
    limit: z.number().int().min(1).max(100).nullable().describe("Max rows to return (default 25)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ status, academic_year, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return unauthenticated();
    const supabase = supabaseForUser(ctx);
    let query = supabase
      .from("applications")
      .select(
        "id,status,academic_year,applicant_full_name,course_of_study,funding_type,funder_name,preferred_accommodation_id,preferred_campus_id,created_at,approved_at,allocated_at",
      )
      .order("created_at", { ascending: false })
      .limit(limit ?? 25);
    if (status) query = query.eq("status", status as never);
    if (academic_year) query = query.eq("academic_year", academic_year);

    const { data, error } = await query;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data ?? [], null, 2) }],
      structuredContent: { applications: data ?? [] },
    };
  },
});
