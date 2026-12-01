import type { ContentPart } from "@/lib/application-ai";
import { chatWithBedrock } from "@/server/ai/bedrock.server";

const REVIEW_ROLES = ["super_admin", "manager", "campus_admin", "university_staff"] as const;

export async function callAI(system: string, content: string | ContentPart[]): Promise<string> {
  // Bedrock takes plain text only: flatten any multi-part content to its text parts.
  const user = typeof content === "string"
    ? content
    : content
      .filter((p): p is Extract<ContentPart, { type: "text" }> => p.type === "text")
      .map((p) => p.text)
      .join("\n")
      .trim();

  try {
    return await chatWithBedrock({
      system,
      messages: [{ role: "user", content: user }],
    });
  } catch (e) {
    throw new Error(`Analysis service failed: ${(e as Error).message}`);
  }
}

type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown }>;
};

export async function assertReviewer(supabase: RpcClient, userId: string): Promise<void> {
  for (const role of REVIEW_ROLES) {
    const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: role });
    if (data === true) return;
  }
  throw new Error("You are not allowed to run checks on applications.");
}
