import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { chatWithBedrock } from "@/server/ai/bedrock.server";

type CvSummary = {
  full_name?: string;
  qualification?: string;
  field_of_study?: string;
  year_of_study?: number | null;
  expected_graduation_year?: number | null;
  province?: string;
  phone?: string;
  skills?: string[];
  career_interests?: string[];
  summary?: string;
};

/**
 * Parse the signed-in student's uploaded CV (PDF in the private `student-cvs`
 * bucket), extract the text, and automatically fill in their Nexus matching profile.
 */
export const parseMyCv = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((d: { path: string }) => {
    if (!d?.path || d.path.length > 400) throw new Error("A CV file path is required");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Path must live inside the student's own folder.
    if (!data.path.startsWith(`${userId}/`)) throw new Error("Not your file");

    const { data: file, error: dlError } = await supabase.storage
      .from("student-cvs")
      .download(data.path);
    if (dlError || !file) throw new Error(dlError?.message ?? "Could not read the uploaded CV");

    const buffer = new Uint8Array(await file.arrayBuffer());
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(buffer);
    const { text } = await extractText(pdf, { mergePages: true });
    const cvText = String(text ?? "").replace(/\s+/g, " ").trim();
    if (cvText.length < 50) {
      throw new Error("We couldn't read any text from that PDF — it may be a scanned image.");
    }

    const raw = (await chatWithBedrock({
      system:
        "You extract a South African student's profile from CV text. Return ONLY minified JSON: " +
        `{"full_name","qualification","field_of_study","year_of_study","expected_graduation_year","province","phone","skills":[],"career_interests":[],"summary"}. ` +
        "Use null for anything not stated. skills max 15 items, career_interests max 6. summary is max 3 sentences. No markdown.",
      messages: [{ role: "user", content: cvText.slice(0, 25000) }],
    })).trim()
      .replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    const first = raw.indexOf("{");
    const last = raw.lastIndexOf("}");
    const parsed = JSON.parse(first >= 0 && last > first ? raw.slice(first, last + 1) : raw) as CvSummary;

    const { data: existing } = await supabase
      .from("student_profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    const patch = {
      user_id: userId,
      full_name: existing?.full_name ?? parsed.full_name ?? null,
      qualification: existing?.qualification ?? parsed.qualification ?? null,
      field_of_study: existing?.field_of_study ?? parsed.field_of_study ?? null,
      year_of_study: existing?.year_of_study ?? parsed.year_of_study ?? null,
      expected_graduation_year:
        existing?.expected_graduation_year ?? parsed.expected_graduation_year ?? null,
      province: existing?.province ?? parsed.province ?? null,
      phone: existing?.phone ?? parsed.phone ?? null,
      skills: existing?.skills?.length ? existing.skills : (parsed.skills ?? []).slice(0, 15),
      career_interests: existing?.career_interests?.length
        ? existing.career_interests
        : (parsed.career_interests ?? []).slice(0, 6),
      bio: existing?.bio ?? parsed.summary ?? null,
      cv_url: data.path,
      cv_text: cvText.slice(0, 20000),
      cv_parsed_at: new Date().toISOString(),
    };

    const { error: upsertError } = await supabase
      .from("student_profiles")
      .upsert(patch, { onConflict: "user_id" });
    if (upsertError) throw upsertError;

    return { ok: true, extracted: parsed, characters: cvText.length };
  });
