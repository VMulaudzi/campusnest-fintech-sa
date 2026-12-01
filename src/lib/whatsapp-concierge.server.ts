/**
 * WhatsApp concierge for students: check maintenance jobs and allowances,
 * and report issues. Identity = registered phone + student number reply.
 * Nothing is saved without an explicit YES confirmation.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

export const VERIFY_MINUTES = 30;
export const MAX_ATTEMPTS = 3;
export const LOCK_MINUTES = 30;

export const CATEGORIES: Array<{ key: string; label: string }> = [
  { key: "plumbing", label: "Plumbing / leaks" },
  { key: "electrical", label: "Electrical" },
  { key: "hot_water", label: "Hot water" },
  { key: "doors_windows", label: "Doors & windows" },
  { key: "appliances", label: "Appliances" },
  { key: "cleaning", label: "Cleaning" },
  { key: "security", label: "Security" },
  { key: "other", label: "Other" },
];

const MENU =
  "What would you like to do?\n1 – My maintenance jobs\n2 – My allowances\n3 – Report an issue\nReply MENU any time, HUMAN to talk to your residence team, or STOP to end.";

type Session = {
  phone: string;
  student_id: string | null;
  verified_until: string | null;
  failed_attempts: number;
  locked_until: string | null;
  state: string;
  draft: Record<string, any>;
};

export function normaliseStudentNumber(v: string) {
  return (v ?? "").replace(/\s+/g, "").toUpperCase();
}

/** Last 9 digits of an SA number, so "+27829…", "0829…" and "829…" all match. */
export function phoneTail(raw: string) {
  const d = (raw ?? "").replace(/\D/g, "");
  return d.length >= 9 ? d.slice(-9) : "";
}

type StudentMatch = { id: string; first_name: string; student_number: string | null; phone: string | null };

/** Students whose saved phone is the same number, whatever format it was typed in. */
export async function findStudentsByPhone(db: any, phone: string): Promise<StudentMatch[]> {
  const tail = phoneTail(phone);
  if (!tail) return [];
  const { data } = await db
    .from("students")
    .select("id, first_name, student_number, phone")
    .ilike("phone", `%${tail.slice(-6)}%`)
    .limit(50);
  return ((data ?? []) as StudentMatch[]).filter((r) => phoneTail(r.phone ?? "") === tail);
}

export function isVerified(s: Pick<Session, "verified_until" | "student_id">, now = Date.now()) {
  return !!s.student_id && !!s.verified_until && new Date(s.verified_until).getTime() > now;
}

const money = (n: number | null | undefined) =>
  `R${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function handleConciergeMessage(db: any, phone: string, rawBody: string): Promise<string | null> {
  const body = (rawBody ?? "").trim();
  const cmd = body.toUpperCase();
  const now = Date.now();

  const students = await findStudentsByPhone(db, phone);
  // Unknown or ambiguous number: let the residence inbox handle it.
  if (students.length !== 1) return null;
  const student = students[0];

  const { data: existing } = await db.from("whatsapp_concierge_sessions").select("*").eq("phone", phone).maybeSingle();
  let s: Session = existing ?? {
    phone, student_id: null, verified_until: null, failed_attempts: 0, locked_until: null, state: "idle", draft: {},
  };
  const save = async (patch: Partial<Session>) => {
    s = { ...s, ...patch };
    await db.from("whatsapp_concierge_sessions").upsert({ ...s, updated_at: new Date().toISOString() });
  };

  if (cmd === "HUMAN") {
    await save({ verified_until: null, state: "idle", draft: {} });
    return null;
  }
  if (cmd === "STOP") {
    await save({ verified_until: null, state: "idle", draft: {} });
    return "Signed out of Grow-Link concierge. Send HI to start again.";
  }

  // The bot is opt-in. Ordinary replies belong to the residence inbox, even
  // when an old verification window or lock is still on record.
  const startCommand = ["HI", "MENU", "1", "2", "3"].includes(cmd);
  const inFlow = ["verify", "report_category", "report_desc", "report_confirm"].includes(s.state);
  if (!startCommand && !inFlow) return null;

  if (s.locked_until && new Date(s.locked_until).getTime() > now) {
    return `For your security this chat is locked. Please try again after ${new Date(s.locked_until).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" })}.`;
  }

  // ---- Identity check ----
  if (!isVerified(s, now) || s.student_id !== student.id) {
    if (s.state !== "verify") {
      await save({ student_id: null, state: "verify", draft: {} });
      return `Hi from Grow-Link 👋 To protect your information, please reply with your full student number.`;
    }
    const ok = !!student.student_number && normaliseStudentNumber(body) === normaliseStudentNumber(student.student_number);
    if (!ok) {
      const attempts = (s.failed_attempts ?? 0) + 1;
      if (attempts >= MAX_ATTEMPTS) {
        await save({ failed_attempts: 0, locked_until: new Date(now + LOCK_MINUTES * 60000).toISOString(), state: "idle" });
        return `That didn't match our records. Chat locked for ${LOCK_MINUTES} minutes.`;
      }
      await save({ failed_attempts: attempts });
      return `That student number doesn't match. ${MAX_ATTEMPTS - attempts} attempt(s) left.`;
    }
    await save({
      student_id: student.id, failed_attempts: 0, locked_until: null, state: "menu", draft: {},
      verified_until: new Date(now + VERIFY_MINUTES * 60000).toISOString(),
    });
    return `Thanks ${student.first_name}, you're verified for ${VERIFY_MINUTES} minutes.\n\n${MENU}`;
  }

  if (cmd === "MENU" || cmd === "HI") {
    await save({ state: "menu", draft: {} });
    return MENU;
  }

  // ---- Report flow ----
  if (s.state === "report_category") {
    const idx = Number(body) - 1;
    const cat = CATEGORIES[idx];
    if (!cat) return "Please reply with a number from the list, or MENU to cancel.";
    await save({ state: "report_desc", draft: { category: cat.key, label: cat.label } });
    return `${cat.label}. Briefly describe the problem (where it is and what's wrong).`;
  }
  if (s.state === "report_desc" && cmd !== "MENU") {
    if (body.length < 5) return "Please give a bit more detail.";
    const draft: Record<string, any> = { ...s.draft, description: body.slice(0, 1000) };
    await save({ state: "report_confirm", draft });
    return `Please confirm your report:\n• Type: ${draft.label}\n• Details: ${draft.description}\n\nReply YES to submit or NO to cancel.`;
  }
  if (s.state === "report_confirm") {
    if (cmd === "NO") { await save({ state: "menu", draft: {} }); return `Cancelled — nothing was saved.\n\n${MENU}`; }
    if (cmd !== "YES") return "Reply YES to submit or NO to cancel.";
    const { data: alloc } = await db.from("allocations")
      .select("room_id, status, rooms:room_id(accommodation_id)")
      .eq("student_id", student.id).in("status", ["active", "pending"])
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    const accommodationId = alloc?.rooms?.accommodation_id;
    if (!accommodationId) { await save({ state: "menu", draft: {} }); return "We couldn't find your room allocation, so the report wasn't saved. Please contact your residence office."; }
    const { data: row, error } = await db.from("maintenance_requests").insert({
      accommodation_id: accommodationId, room_id: alloc.room_id, student_id: student.id,
      title: `${s.draft.label} (WhatsApp)`, description: s.draft.description, category: s.draft.category,
      priority: "medium", status: "open", area_type: "room", reporter_role: "student",
      reporter_name: student.first_name, reporter_contact: phone,
    }).select("id").single();
    await save({ state: "menu", draft: {} });
    if (error || !row) { console.error("concierge report failed", error); return "Sorry, we couldn't save that report. Please try again later."; }
    return `✅ Reported. Reference ${String(row.id).slice(0, 8).toUpperCase()}. Your residence team has been notified.\n\n${MENU}`;
  }

  // ---- Menu ----
  if (cmd === "1") {
    const { data } = await db.from("maintenance_requests").select("id, title, status, created_at")
      .eq("student_id", student.id).order("created_at", { ascending: false }).limit(5);
    await save({ state: "menu" });
    if (!data?.length) return `You have no maintenance reports.\n\n${MENU}`;
    const lines = data.map((r: any) => `• ${r.title} — ${String(r.status).replace(/_/g, " ")} (${String(r.id).slice(0, 8).toUpperCase()})`);
    return `Your latest jobs:\n${lines.join("\n")}\n\n${MENU}`;
  }
  if (cmd === "2") {
    const { data } = await db.from("pay_student_payouts").select("category, period_month, net_amount, status, settlement_status")
      .eq("student_id", student.id).order("period_month", { ascending: false }).limit(5);
    await save({ state: "menu" });
    if (!data?.length) return `No allowance payments on record yet.\n\n${MENU}`;
    const lines = data.map((p: any) => `• ${String(p.period_month).slice(0, 7)} ${String(p.category).replace(/_/g, " ")}: ${money(p.net_amount)} — ${String(p.settlement_status ?? p.status).replace(/_/g, " ")}`);
    return `Your allowances:\n${lines.join("\n")}\n\n${MENU}`;
  }
  if (cmd === "3") {
    await save({ state: "report_category", draft: {} });
    return `What type of issue?\n${CATEGORIES.map((c, i) => `${i + 1} – ${c.label}`).join("\n")}\n(For WiFi problems please use the Internet page in the student portal so a speed test is included.)`;
  }
  return null;
}

export function twiml(message: string) {
  const esc = message.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${esc}</Message></Response>`;
}
