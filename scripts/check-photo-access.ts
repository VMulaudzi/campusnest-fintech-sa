import { createClient } from "@supabase/supabase-js";
const url = process.env.VITE_SUPABASE_URL!, key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
for (const email of ["uvu.student@demo.grow-link.co.za","lowveld.landlord@demo.grow-link.co.za"]) {
  const c = createClient(url, key, { auth: { persistSession: false } });
  const { error: e } = await c.auth.signInWithPassword({ email, password: "UvuDemo2026!" });
  if (e) { console.log(email, "login", e.message); continue; }
  const { data: accs, error } = await c.from("accommodations").select("id,name,photos").eq("id","75816038-2d35-4f05-acea-af2554481043");
  console.log(email, "acc", error?.message, JSON.stringify(accs));
  const { data: pub, error: pe } = await c.from("accommodations_public").select("id").eq("id","75816038-2d35-4f05-acea-af2554481043");
  console.log(" pub", pe?.message, pub?.length);
  const s = await c.storage.from("accommodation-photos").createSignedUrls(["75816038-2d35-4f05-acea-af2554481043/lowveld_sharing_room.jpg"], 60);
  console.log(" sign", s.error?.message, JSON.stringify(s.data?.map(d=>[!!d.signedUrl,d.error])));
}
