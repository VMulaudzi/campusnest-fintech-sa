import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ reply: null as string | null, writes: [] as Array<{ table: string; value: any }>, failInsert: false }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
vi.mock("@/lib/whatsapp-concierge.server", () => ({
  handleConciergeMessage: async () => fixture.reply,
  twiml: (text: string) => `<Response><Message>${text}</Message></Response>`,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table: string) {
      const chain: any = {
        select: () => chain, eq: () => chain, order: () => chain, limit: () => chain,
        maybeSingle: async () => ({ data: { id: "thread-a", unread_count: 2 } }),
        insert: async (value: unknown) => { fixture.writes.push({ table, value }); return { error: fixture.failInsert ? { message: "Unavailable" } : null }; },
        update: (value: unknown) => ({ eq: async () => { fixture.writes.push({ table, value }); return { error: null }; } }),
      };
      return chain;
    },
  },
}));
import { Route } from "@/routes/api/public/webhooks/whatsapp-inbound";

const post = (Route as unknown as { server: { handlers: { POST: (args: { request: Request }) => Promise<Response> } } }).server.handlers.POST;
function inbound(body: string, token = "test-webhook-token") {
  return post({ request: new Request(`http://localhost/api/public/webhooks/whatsapp-inbound?token=${token}`, {
    method: "POST", body: new URLSearchParams({ From: "whatsapp:+27820000000", Body: body, MessageSid: "test-sid" }),
  }) });
}

describe("WhatsApp inbound delivery", () => {
  beforeEach(() => {
    vi.stubEnv("TWILIO_INBOUND_TOKEN", "test-webhook-token");
    fixture.reply = null;
    fixture.writes = [];
    fixture.failInsert = false;
  });
  it("persists a student reply and increases the residence unread count", async () => {
    const response = await inbound("the plumber still hasn't come");
    expect(response.status).toBe(200);
    expect(fixture.writes[0]).toMatchObject({ table: "whatsapp_messages", value: { thread_id: "thread-a", body: "the plumber still hasn't come", direction: "inbound" } });
    expect(fixture.writes[1]).toMatchObject({ table: "whatsapp_threads", value: { unread_count: 3 } });
  });
  it("also persists a message before returning a concierge verification reply", async () => {
    fixture.reply = "Please reply with your student number";
    const response = await inbound("HI");
    expect(fixture.writes).toHaveLength(2);
    expect(fixture.writes[0].value.body).toBe("HI");
    expect(await response.text()).toContain(fixture.reply);
  });
  it("does not acknowledge messages that failed to save", async () => {
    fixture.failInsert = true;
    expect((await inbound("Please help")).status).toBe(500);
    expect(fixture.writes).toHaveLength(1);
  });
  it("rejects unauthenticated callers without writing messages", async () => {
    expect((await inbound("HI", "wrong-token")).status).toBe(401);
    expect(fixture.writes).toHaveLength(0);
  });
});