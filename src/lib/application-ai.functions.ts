import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import {
  APPLICATION_BUCKET,
  VERIFICATION_INSTRUCTIONS,
  countBy,
  parseAIJSON,
  toBase64,
  type ContentPart,
  type VerificationResult,
} from "@/lib/application-ai";
import { assertReviewer, callAI } from "@/server/ai/application-ai.server";

export const verifyApplicationDocuments = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((input: { applicationId: string }) => {
    if (!input?.applicationId) throw new Error("applicationId is required");
    return input;
  })
  .handler(async ({ data, context }): Promise<VerificationResult> => {
    const { supabase, userId } = context;
    await assertReviewer(supabase as never, userId);

    const { data: app, error } = await supabase
      .from("applications")
      .select(
        "id, academic_year, applicant_full_name, applicant_id_number, funding_type, funder_name, funding_reference, funder_liability_accepted, funder_liability_signed_name, student:students(first_name, last_name, id_number)",
      )
      .eq("id", data.applicationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!app) throw new Error("Application not found");

    const { data: docs } = await supabase
      .from("application_documents")
      .select("doc_type, title, storage_path, mime_type")
      .eq("application_id", data.applicationId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const parts: ContentPart[] = [];
    for (const doc of docs ?? []) {
      const dl = await supabaseAdmin.storage.from(APPLICATION_BUCKET).download(doc.storage_path);
      if (dl.error || !dl.data) continue;
      const buf = new Uint8Array(await dl.data.arrayBuffer());
      const isPdf =
        (doc.mime_type ?? "").includes("pdf") || doc.storage_path.toLowerCase().endsWith(".pdf");
      if (isPdf) {
        try {
          const { extractText, getDocumentProxy } = await import("unpdf");
          const pdf = await getDocumentProxy(buf);
          const { text } = await extractText(pdf, { mergePages: true });
          parts.push({
            type: "text",
            text: `--- DOCUMENT [${doc.doc_type}] "${doc.title}" (PDF text) ---\n${String(text).slice(0, 12000)}`,
          });
        } catch {
          parts.push({
            type: "text",
            text: `--- DOCUMENT [${doc.doc_type}] "${doc.title}" could not be read ---`,
          });
        }
      } else {
        parts.push({ type: "text", text: `--- DOCUMENT [${doc.doc_type}] "${doc.title}" (image) ---` });
        parts.push({
          type: "image_url",
          image_url: { url: `data:${doc.mime_type || "image/jpeg"};base64,${toBase64(buf)}` },
        });
      }
    }

    const student = (app as { student?: { first_name?: string; last_name?: string; id_number?: string } | null })
      .student;
    const claimed = {
      full_name:
        app.applicant_full_name || [student?.first_name, student?.last_name].filter(Boolean).join(" ") || null,
      id_number: app.applicant_id_number || student?.id_number || null,
      academic_year: app.academic_year,
      funding_type: app.funding_type,
      funder_name: app.funder_name,
      funding_reference: app.funding_reference,
      funder_liability_accepted: app.funder_liability_accepted,
      funder_liability_signed_name: app.funder_liability_signed_name,
    };

    let result: VerificationResult;

    if (parts.length === 0) {
      result = {
        status: "fail",
        summary: "No readable documents are attached to this application.",
        checks: [
          { key: "id_copy", label: "ID copy", status: "missing", detail: "No ID document uploaded." },
          {
            key: "proof_of_registration",
            label: "Proof of registration",
            status: "missing",
            detail: "No proof of registration uploaded.",
          },
        ],
        extracted: {},
        checked_at: new Date().toISOString(),
      };
    } else {
      parts.unshift({
        type: "text",
        text:
          "Verify this South African student accommodation application against the attached documents.\n" +
          `Application data: ${JSON.stringify(claimed)}\n\n` +
          VERIFICATION_INSTRUCTIONS,
      });
      const raw = await callAI(
        "You are a meticulous student housing compliance officer. You read identity and academic documents and report only what you can actually see. Return ONLY minified JSON, no markdown or prose.",
        parts,
      );
      try {
        const parsed = parseAIJSON<Omit<VerificationResult, "checked_at">>(raw);
        result = { ...parsed, checked_at: new Date().toISOString() };
        if (!Array.isArray(result.checks)) result.checks = [];
      } catch {
        throw new Error("The response could not be read. Please try again.");
      }
    }

    await supabase
      .from("applications")
      .update({
        ai_verification: result as never,
        ai_verification_status: result.status,
        ai_verified_at: result.checked_at,
      })
      .eq("id", data.applicationId);

    return result;
  });

export const accommodationInsights = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((input: { prompt?: string; campusId?: string; accommodationId?: string }) => input ?? {})
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertReviewer(supabase as never, userId);

    let accQuery = supabase
      .from("accommodations")
      .select("id, name, total_rooms, accreditation_status, campus:campuses(id, name, university:universities(name))")
      .limit(200);
    if (data.campusId) accQuery = accQuery.eq("campus_id", data.campusId);
    if (data.accommodationId) accQuery = accQuery.eq("id", data.accommodationId);
    const { data: accommodations } = await accQuery;

    const { data: apps } = await supabase
      .from("applications")
      .select("status, academic_year, funding_type, preferred_campus_id, accommodation_id, ai_verification_status")
      .limit(2000);
    const { data: allocations } = await supabase.from("allocations").select("status").limit(2000);
    const { data: maintenance } = await supabase
      .from("maintenance_requests")
      .select("status, category, priority, accommodation_id")
      .limit(1000);

    const snapshot = {
      accommodations: (accommodations ?? []).map((a) => {
        const campus = (a as { campus?: { name?: string; university?: { name?: string } | null } | null }).campus;
        return {
          id: a.id,
          name: a.name,
          rooms: a.total_rooms,
          accreditation: a.accreditation_status,
          campus: campus?.name ?? null,
          university: campus?.university?.name ?? null,
        };
      }),
      applications_by_status: countBy(apps ?? [], (a) => String(a.status)),
      applications_by_funding: countBy(apps ?? [], (a) => a.funding_type ?? "unspecified"),
      document_checks: countBy(apps ?? [], (a) => a.ai_verification_status ?? "not_checked"),
      active_allocations: (allocations ?? []).filter((a) => a.status === "active").length,
      allocations_by_status: countBy(allocations ?? [], (a) => String(a.status)),
      maintenance_by_category: countBy(maintenance ?? [], (m) => String(m.category)),
      maintenance_open: (maintenance ?? []).filter((m) => m.status !== "completed" && m.status !== "cancelled")
        .length,
    };

    const question = (data.prompt ?? "").trim();
    const report = await callAI(
      "You are the operations analyst for Grow-Link Student Living in South Africa. Write concise, decision-ready markdown for a property manager: short headings, bullet points, concrete numbers from the data, and a final 'Recommended actions' list. Never invent figures that are not in the data.",
      `Portfolio snapshot (JSON):\n${JSON.stringify(snapshot)}\n\n${
        question ? `Manager's question: ${question}` : "Produce a general accommodation performance report."
      }`,
    );

    return { report, snapshot };
  });
