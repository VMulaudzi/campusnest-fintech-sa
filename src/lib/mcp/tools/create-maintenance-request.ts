import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, unauthenticated } from "../supabase";

export default defineTool({
  name: "create_maintenance_request",
  title: "Log a maintenance request",
  description:
    "Log a new maintenance request against a residence (and optionally a room) as the signed-in user.",
  inputSchema: {
    accommodation_id: z
      .string()
      .uuid()
      .describe("Residence/accommodation id the issue belongs to."),
    title: z.string().trim().min(3).describe("Short summary of the issue."),
    description: z.string().trim().nullable().describe("Detail about the fault."),
    category: z
      .enum([
        "electrical",
        "plumbing",
        "structural",
        "appliance",
        "cleaning",
        "security",
        "internet",
        "other",
      ])
      .describe("Trade category."),
    priority: z.enum(["low", "medium", "high", "urgent"]).describe("Urgency of the issue."),
    area_type: z.enum(["room", "common_area", "service"]).describe("Where the issue is."),
    room_id: z.string().uuid().nullable().describe("Room id when the issue is inside a room."),
    common_area: z
      .string()
      .trim()
      .nullable()
      .describe("Common area name when area_type is common_area."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    if (!ctx.isAuthenticated()) return unauthenticated();
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("maintenance_requests")
      .insert({
        accommodation_id: input.accommodation_id,
        title: input.title,
        description: input.description ?? null,
        category: input.category,
        priority: input.priority,
        area_type: input.area_type,
        room_id: input.room_id ?? null,
        common_area: input.common_area ?? null,
        reporter_contact: ctx.getUserEmail() ?? null,
      })
      .select("id,title,status,category,priority,created_at")
      .maybeSingle();

    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      structuredContent: { request: data },
    };
  },
});
