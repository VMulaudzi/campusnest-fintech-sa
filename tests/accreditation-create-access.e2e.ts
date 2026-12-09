/**
 * Who can start and work on an accreditation.
 *
 * - University staff start a draft for a residence serving their university, answer its checklist and add evidence.
 * - University staff cannot start one for another university's residence, or start one already accredited.
 * - Landlords start a draft for their own residence only; they cannot set a result or reference, or change checklist answers.
 * - The score card is calculated from the checklist: it updates on every answer and nobody can type or add a score.
 *
 * Run with:  bun tests/accreditation-create-access.e2e.ts
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
let failed = 0;
const check = (name: string, pass: boolean, detail = "") => {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`);
};
const cleanup: Array<() => Promise<unknown>> = [];
const stamp = Date.now();

async function must<T>(
  p: PromiseLike<{ data: T; error: { message: string } | null }>,
  what: string,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

async function signedIn(
  role: string,
  universityId?: string,
): Promise<{ c: SupabaseClient; uid: string }> {
  const email = `acc-create-${role}-${stamp}-${Math.random().toString(36).slice(2, 6)}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  const uid = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(uid));
  cleanup.unshift(() => admin.from("user_roles").delete().eq("user_id", uid));
  await must(admin.from("user_roles").insert({ user_id: uid, role } as never), "role");
  if (universityId) {
    await must(
      admin
        .from("staff_university_assignments")
        .insert({ user_id: uid, university_id: universityId } as never),
      "assignment",
    );
    cleanup.unshift(() => admin.from("staff_university_assignments").delete().eq("user_id", uid));
  }
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  await c.auth.signInWithPassword({ email, password });
  return { c, uid };
}

const created: string[] = [];
const track = (r: { data: unknown }) => {
  const id = (r.data as { id?: string } | null)?.id;
  if (id) created.push(id);
  return id;
};

try {
  const uniA = (await must(
    admin
      .from("universities")
      .insert({ name: `ZZ Create Uni A ${stamp}` } as never)
      .select("id")
      .single(),
    "uni A",
  )) as { id: string };
  const uniB = (await must(
    admin
      .from("universities")
      .insert({ name: `ZZ Create Uni B ${stamp}` } as never)
      .select("id")
      .single(),
    "uni B",
  )) as { id: string };
  cleanup.push(() => admin.from("universities").delete().in("id", [uniA.id, uniB.id]));

  const staffA = await signedIn("university_staff", uniA.id);
  const landlord = await signedIn("accommodation_provider");

  const resA = (await must(
    admin
      .from("accommodations")
      .insert({ name: `ZZ Create Res A ${stamp}`, owner_user_id: landlord.uid } as never)
      .select("id")
      .single(),
    "res A",
  )) as { id: string };
  const resB = (await must(
    admin
      .from("accommodations")
      .insert({ name: `ZZ Create Res B ${stamp}` } as never)
      .select("id")
      .single(),
    "res B",
  )) as { id: string };
  cleanup.push(() => admin.from("accommodations").delete().in("id", [resA.id, resB.id]));
  await must(
    admin.from("accommodation_universities").insert([
      { accommodation_id: resA.id, university_id: uniA.id },
      { accommodation_id: resB.id, university_id: uniB.id },
    ] as never),
    "links",
  );
  cleanup.unshift(() =>
    admin.from("accommodation_universities").delete().in("accommodation_id", [resA.id, resB.id]),
  );
  cleanup.unshift(() => admin.from("accreditation_applications").delete().in("id", created));

  // University staff
  const sOwn = await staffA.c
    .from("accreditation_applications")
    .insert({ accommodation_id: resA.id } as never)
    .select("id")
    .single();
  const appId = track(sOwn);
  check(
    "university staff can start a draft for a residence serving their university",
    !sOwn.error && !!appId,
    sOwn.error?.message,
  );

  const sOther = await staffA.c
    .from("accreditation_applications")
    .insert({ accommodation_id: resB.id } as never)
    .select("id");
  (sOther.data ?? []).forEach((r) => created.push((r as { id: string }).id));
  check("university staff cannot start one for another university's residence", !!sOther.error);

  const sAcc = await staffA.c
    .from("accreditation_applications")
    .insert({ accommodation_id: resA.id, status: "accredited" } as never)
    .select("id");
  (sAcc.data ?? []).forEach((r) => created.push((r as { id: string }).id));
  check("university staff cannot start one already marked accredited", !!sAcc.error);

  if (appId) {
    // The score card is calculated from the checklist: staff answer the checklist, nobody types a score.
    const { data: item } = await admin
      .from("accreditation_checklist_items")
      .select("id, requirement:accreditation_requirements!inner(answer_type, is_mandatory)")
      .eq("application_id", appId)
      .eq("requirement.answer_type", "status")
      .eq("requirement.is_mandatory", false)
      .limit(1)
      .maybeSingle();
    if (item) {
      const up = await staffA.c
        .from("accreditation_checklist_items")
        .update({ status: "compliant" } as never)
        .eq("id", (item as { id: string }).id)
        .select("id");
      check(
        "university staff can answer the checklist of a linked accreditation",
        !up.error && (up.data ?? []).length === 1,
        up.error?.message,
      );
      const { data: after } = await admin
        .from("accreditation_applications")
        .select("section_scores")
        .eq("id", appId)
        .single();
      const met = (
        (after as { section_scores: { scored: number }[] | null })?.section_scores ?? []
      ).reduce((n, a) => n + Number(a.scored), 0);
      check(
        "the score card counts the checklist answer straight away",
        met >= 1,
        `items met on score card: ${met}`,
      );
      const lup = await landlord.c
        .from("accreditation_checklist_items")
        .update({ status: "non_compliant" } as never)
        .eq("id", (item as { id: string }).id)
        .select("id");
      check("landlord cannot change checklist answers", (lup.data ?? []).length === 0);
    } else {
      check("new accreditation has checklist items to answer", false, "no checklist items seeded");
    }
    const anyScore = await admin.from("accreditation_scores").select("id").limit(1).maybeSingle();
    if (anyScore.data) {
      const sup = await staffA.c
        .from("accreditation_scores")
        .update({ score: 5 } as never)
        .eq("id", (anyScore.data as { id: string }).id)
        .select("id");
      check(
        "nobody can type a score by hand",
        !!sup.error || (sup.data ?? []).length === 0,
        "manual score update was accepted",
      );
    }
    const sIns = await staffA.c
      .from("accreditation_scores")
      .insert({ application_id: appId, criterion_id: appId, score: 5 } as never)
      .select("id");
    check("nobody can add a manual score", !!sIns.error);
    const doc = await staffA.c
      .from("accreditation_documents")
      .insert({
        application_id: appId,
        title: "Staff evidence",
        storage_path: `${appId}/evidence/x/test.pdf`,
      } as never)
      .select("id")
      .single();
    check(
      "university staff can attach evidence to a linked accreditation",
      !doc.error,
      doc.error?.message,
    );
  }

  // Landlord
  const lOwn = await landlord.c
    .from("accreditation_applications")
    .insert({ accommodation_id: resA.id } as never)
    .select("id")
    .single();
  const lAppId = track(lOwn);
  check(
    "landlord can start a draft for their own residence",
    !lOwn.error && !!lAppId,
    lOwn.error?.message,
  );

  const lOther = await landlord.c
    .from("accreditation_applications")
    .insert({ accommodation_id: resB.id } as never)
    .select("id");
  (lOther.data ?? []).forEach((r) => created.push((r as { id: string }).id));
  check("landlord cannot start one for someone else's residence", !!lOther.error);

  const lAcc = await landlord.c
    .from("accreditation_applications")
    .insert({ accommodation_id: resA.id, status: "accredited", valid_until: "2030-01-01" } as never)
    .select("id");
  (lAcc.data ?? []).forEach((r) => created.push((r as { id: string }).id));
  check("landlord cannot start one already accredited", !!lAcc.error);

  const lRef = await landlord.c
    .from("accreditation_applications")
    .insert({ accommodation_id: resA.id, reference: "FAKE-REF" } as never)
    .select("id");
  (lRef.data ?? []).forEach((r) => created.push((r as { id: string }).id));
  check("landlord cannot set their own accreditation reference", !!lRef.error);

  if (lAppId) {
    const ldoc = await landlord.c
      .from("accreditation_documents")
      .insert({
        application_id: lAppId,
        title: "Landlord COO",
        storage_path: `${lAppId}/evidence/x/coo.pdf`,
        uploaded_by: landlord.uid,
      } as never)
      .select("id")
      .single();
    check(
      "landlord can attach evidence to their own open application",
      !ldoc.error,
      ldoc.error?.message,
    );
  }
} finally {
  for (const fn of cleanup) {
    try {
      await fn();
    } catch {
      /* best effort */
    }
  }
}
if (failed) process.exit(1);
console.log("All checks passed");
