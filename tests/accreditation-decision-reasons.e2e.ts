/**
 * Accreditation decisions follow the score card.
 *
 * - A rejection is only accepted when the score card says Reject; the reason is written from the
 *   checklist items that failed (decision_reasons + rejection_reason), never typed by hand.
 * - A residence can't be accredited (fully or conditionally) while the score card says Reject.
 * - A conditional accreditation records the items that must be fixed; a full accreditation records none.
 *
 * Run with:  bun tests/accreditation-decision-reasons.e2e.ts
 */
import { createClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
let failed = 0;
const check = (name: string, pass: boolean, detail = "") => {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`);
};
const cleanup: Array<() => PromiseLike<unknown>> = [];
const stamp = Date.now();

async function must<T>(
  p: PromiseLike<{ data: T; error: { message: string } | null }>,
  what: string,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}
type Reason = { requirement_id: string; title: string; mandatory: boolean; reason: string };
type AppRow = {
  status: string;
  pass_status: string | null;
  total_score: number | null;
  decision_reasons: Reason[] | null;
  rejection_reason: string | null;
};
const readApp = async (id: string) =>
  (await must(
    admin
      .from("accreditation_applications")
      .select("status, pass_status, total_score, decision_reasons, rejection_reason")
      .eq("id", id)
      .single(),
    "read app",
  )) as unknown as AppRow;
const setStatus = (id: string, status: string) =>
  admin
    .from("accreditation_applications")
    .update({ status } as never)
    .eq("id", id);

try {
  const res = (await must(
    admin
      .from("accommodations")
      .insert({ name: `ZZ Decision Res ${stamp}` } as never)
      .select("id")
      .single(),
    "res",
  )) as { id: string };
  cleanup.push(() => admin.from("accommodations").delete().eq("id", res.id));
  const app = (await must(
    admin
      .from("accreditation_applications")
      .insert({ accommodation_id: res.id, status: "draft" } as never)
      .select("id")
      .single(),
    "app",
  )) as { id: string };
  cleanup.unshift(() => admin.from("accreditation_applications").delete().eq("id", app.id));
  cleanup.unshift(() =>
    admin.from("accreditation_documents").delete().eq("application_id", app.id),
  );

  type Item = {
    id: string;
    requirement_id: string;
    requirement: {
      title: string;
      is_mandatory: boolean;
      answer_type: string;
      standard_code: string | null;
      category: string;
    };
  };
  let items = (await must(
    admin
      .from("accreditation_checklist_items")
      .select(
        "id, requirement_id, requirement:accreditation_requirements(title, is_mandatory, answer_type, standard_code, category)",
      )
      .eq("application_id", app.id),
    "items",
  )) as unknown as Item[];
  // Keep plain status items so the test controls every answer.
  const measured = items
    .filter((i) => i.requirement.answer_type !== "status" && !i.requirement.is_mandatory)
    .map((i) => i.id);
  if (measured.length)
    await must(
      admin.from("accreditation_checklist_items").delete().in("id", measured),
      "drop measured items",
    );
  items = items.filter((i) => !measured.includes(i.id));
  const mandatory = items.filter((i) => i.requirement.is_mandatory);
  const others = items.filter((i) => !i.requirement.is_mandatory);
  check(
    "test checklist has mandatory certificates and scored items",
    mandatory.length >= 7 && others.length >= 5,
    `${mandatory.length}/${others.length}`,
  );

  for (const m of mandatory) {
    await must(
      admin.from("accreditation_documents").insert({
        application_id: app.id,
        requirement_id: m.requirement_id,
        title: `${m.requirement.title}.pdf`,
        mime_type: "application/pdf",
        file_url: "https://example.com/cert.pdf",
      } as never),
      "evidence",
    );
  }
  await must(
    admin
      .from("accreditation_checklist_items")
      .update({ status: "compliant" } as never)
      .eq("application_id", app.id),
    "all compliant",
  );
  let a = await readApp(app.id);
  check(
    "all items met → score card Accredit",
    a.pass_status === "accredit",
    `${a.pass_status} ${a.total_score}`,
  );

  const rej1 = await setStatus(app.id, "rejected");
  check(
    "cannot reject when the score card says Accredit",
    !!rej1.error && /Cannot reject/.test(rej1.error.message),
    rej1.error?.message,
  );

  const acc1 = await setStatus(app.id, "accredited");
  a = await readApp(app.id);
  check(
    "full accreditation is accepted and records no reasons",
    !acc1.error &&
      a.status === "accredited" &&
      Array.isArray(a.decision_reasons) &&
      a.decision_reasons.length === 0,
    acc1.error?.message,
  );
  await must(setStatus(app.id, "draft"), "back to draft");

  // Conditional: fail scored items one by one until the score card is Conditional.
  const failedIds: string[] = [];
  for (const o of others) {
    await must(
      admin
        .from("accreditation_checklist_items")
        .update({ status: "non_compliant" } as never)
        .eq("id", o.id),
      "fail item",
    );
    failedIds.push(o.requirement_id);
    a = await readApp(app.id);
    if (a.pass_status !== "accredit") break;
  }
  check(
    "failing scored items brings the score card to Conditional",
    a.pass_status === "conditional",
    `${a.pass_status} ${a.total_score}`,
  );
  const rej2 = await setStatus(app.id, "rejected");
  check(
    "cannot reject when the score card says Conditional",
    !!rej2.error && /Cannot reject/.test(rej2.error.message),
    rej2.error?.message,
  );
  const acc2 = await setStatus(app.id, "accredited");
  a = await readApp(app.id);
  const condIds = (a.decision_reasons ?? []).map((r) => r.requirement_id).sort();
  check(
    "conditional accreditation lists exactly the failed items as conditions",
    !acc2.error &&
      JSON.stringify(condIds) === JSON.stringify([...failedIds].sort()) &&
      (a.decision_reasons ?? []).every((r) => r.reason === "not_met" && !r.mandatory),
    acc2.error?.message ?? JSON.stringify(a.decision_reasons),
  );
  check("conditional accreditation has no rejection reason", a.rejection_reason === null);
  await must(setStatus(app.id, "draft"), "back to draft");

  // Reject: a mandatory certificate loses its file.
  const fire = mandatory.find((m) => m.requirement.standard_code === "FIRE") ?? mandatory[0];
  await must(
    admin
      .from("accreditation_documents")
      .delete()
      .eq("application_id", app.id)
      .eq("requirement_id", fire.requirement_id),
    "remove fire evidence",
  );
  a = await readApp(app.id);
  check(
    "a mandatory certificate without a file → score card Reject",
    a.pass_status === "reject",
    `${a.pass_status}`,
  );
  const acc3 = await setStatus(app.id, "accredited");
  check(
    "cannot accredit when the score card says Reject",
    !!acc3.error && /Cannot accredit/.test(acc3.error.message),
    acc3.error?.message,
  );

  await must(
    admin
      .from("accreditation_applications")
      .update({ status: "rejected", rejection_reason: "typed by hand" } as never)
      .eq("id", app.id),
    "reject",
  );
  a = await readApp(app.id);
  const fireReason = (a.decision_reasons ?? []).find(
    (r) => r.requirement_id === fire.requirement_id,
  );
  check(
    "rejection lists the certificate as 'no certificate attached'",
    fireReason?.reason === "no_evidence" && fireReason.mandatory === true,
    JSON.stringify(a.decision_reasons),
  );
  check(
    "rejection also lists the scored items that were not met",
    failedIds.every((id) => (a.decision_reasons ?? []).some((r) => r.requirement_id === id)),
  );
  check(
    "rejection reason is written from the score card, not typed by hand",
    !!a.rejection_reason &&
      a.rejection_reason !== "typed by hand" &&
      a.rejection_reason.startsWith("Score card result: Reject") &&
      a.rejection_reason.includes(`${fire.requirement.title} (no certificate attached)`),
    a.rejection_reason ?? "",
  );
} catch (e) {
  failed++;
  console.error("ERROR", e);
} finally {
  for (const c of cleanup) {
    try {
      await c();
    } catch {
      /* best effort */
    }
  }
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll decision-reason checks passed");
process.exit(failed ? 1 : 0);
