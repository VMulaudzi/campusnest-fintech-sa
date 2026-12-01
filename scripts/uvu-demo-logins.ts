// Renames the demo university logins from the old ump.* addresses to uvu.* and sets the shared
// demo password, so decks and run sheets carry no old university name. Safe to re-run.
import { createClient } from "@supabase/supabase-js";
const db = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const PASSWORD = "UvuDemo2026!";
const RENAMES: Record<string, { email: string; name?: string }> = {
  "ump.housing@demo.grow-link.co.za": { email: "uvu.housing@demo.grow-link.co.za", name: "Thandi Mokoena (UVU Housing)" },
  "ump.finance@demo.grow-link.co.za": { email: "uvu.finance@demo.grow-link.co.za", name: "Sipho Nkosi (UVU Finance)" },
  "ump.student@demo.grow-link.co.za": { email: "uvu.student@demo.grow-link.co.za" },
};
const KEEP = ["uvu.facilities@demo.grow-link.co.za", "uvu.success@demo.grow-link.co.za", "lowveld.landlord@demo.grow-link.co.za"];
const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
for (const u of data.users) {
  const r = RENAMES[u.email ?? ""];
  const keepOrDone = KEEP.includes(u.email ?? "") || Object.values(RENAMES).some((x) => x.email === u.email);
  if (!r && !keepOrDone) continue;
  const attrs: Record<string, unknown> = { password: PASSWORD };
  if (r) {
    attrs.email = r.email;
    attrs.email_confirm = true;
    if (r.name) attrs.user_metadata = { ...u.user_metadata, full_name: r.name };
  }
  const { error } = await db.auth.admin.updateUserById(u.id, attrs);
  if (error) throw new Error(`${u.email}: ${error.message}`);
  if (r) {
    await db.from("profiles").update({ email: r.email, ...(r.name ? { full_name: r.name } : {}) } as never).eq("id", u.id);
  }
  console.log("updated", u.email, "→", r?.email ?? u.email);
}
