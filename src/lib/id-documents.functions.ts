import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Returns a 5-minute link to an ID document after recording who opened it. */
export const getIdDocumentLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: doc, error } = await sb
      .from("student_id_documents")
      .select("id, user_id, storage_path, deleted_at")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !doc || doc.deleted_at) throw new Error("Document not found or not allowed.");
    const { error: logErr } = await sb.from("id_document_access_log").insert({
      document_id: doc.id,
      owner_user_id: doc.user_id,
      accessed_by: context.userId,
      action: "view",
    });
    if (logErr) throw new Error("Could not record access; link not issued.");
    const { data: signed, error: sErr } = await sb.storage
      .from("student-id-documents")
      .createSignedUrl(doc.storage_path, 300);
    if (sErr || !signed) throw new Error("Could not open the document.");
    return { url: signed.signedUrl as string };
  });
