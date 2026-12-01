import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { assertAnyRole, NEXUS_ADMIN_ROLES } from "@/lib/authz";

/**
 * Scrape one external opportunity source, extract listings and stage them
 * as INACTIVE drafts for admin review. Nothing is auto-published.
 * Shares the scheduled scraper's logic so both find each listing's own page.
 */
export const scrapeSource = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((d: { sourceId: string }) => {
    if (!d?.sourceId) throw new Error("sourceId is required");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAnyRole(supabase as never, userId, NEXUS_ADMIN_ROLES, "You are not allowed to run bursary scrapes.");

    const { data: source, error: srcErr } = await supabase
      .from("opportunity_sources")
      .select("id, name, url, default_type")
      .eq("id", data.sourceId)
      .maybeSingle();
    if (srcErr) throw srcErr;
    if (!source) throw new Error("Source not found or you do not have access to it");

    const { scrapeOneSource } = await import("@/server/nexus/opportunity-scraping.server");
    const result = await scrapeOneSource(supabase as never, source as never, userId);
    if ("error" in result && result.error) throw new Error(result.error);
    return { found: result.found ?? 0, created: result.created ?? 0 };
  });

/** Scrape every active source in sequence. */
export const scrapeAllSources = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await assertAnyRole(supabase as never, userId, NEXUS_ADMIN_ROLES, "You are not allowed to run bursary scrapes.");
    const { data: sources } = await supabase
      .from("opportunity_sources")
      .select("id")
      .eq("is_active", true)
      .limit(20);
    return { queued: (sources ?? []).length };
  });

/**
 * Repairs Apply links that open a directory's home, search or category page:
 * looks up each listing's own page and saves it. Works through listings in
 * small batches; call again with `nextCursor` until it returns null.
 */
export const repairApplyLinks = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((d: { cursor?: string | null }) => ({
    cursor: typeof d?.cursor === "string" && /^[0-9a-f-]{36}$/i.test(d.cursor) ? d.cursor : null,
  }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertAnyRole(supabase as never, userId, NEXUS_ADMIN_ROLES, "You are not allowed to repair opportunity links.");
    const { isSpecificListingUrl } = await import("@/lib/opportunity-links");
    const { fetchPageLinks, findListingUrl } = await import("@/server/nexus/opportunity-links.server");

    let q = supabase
      .from("opportunities")
      .select("id, title, provider_org, application_url")
      .order("id", { ascending: true })
      .limit(200);
    if (data.cursor) q = q.gt("id", data.cursor);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    if (!rows?.length) return { checked: 0, fixed: 0, nextCursor: null as string | null };

    const generic = rows.filter((r) => r.application_url && !isSpecificListingUrl(r.application_url)).slice(0, 20);
    const lastChecked = generic.length === 20 ? generic[19]!.id : rows[rows.length - 1]!.id;

    const { data: sources } = await supabase.from("opportunity_sources").select("url");
    const hostOf = (u: string) => {
      try { return new URL(u).host.replace(/^www\./, ""); } catch { return ""; }
    };
    const pageCache = new Map<string, Awaited<ReturnType<typeof fetchPageLinks>>["links"]>();
    let fixed = 0;
    for (const r of generic) {
      const host = hostOf(r.application_url!);
      const sourceUrl = (sources ?? []).map((s) => s.url as string).find((u) => hostOf(u) === host) ?? r.application_url!;
      if (!pageCache.has(host)) {
        try { pageCache.set(host, (await fetchPageLinks(sourceUrl)).links); } catch { pageCache.set(host, []); }
      }
      const url = await findListingUrl({
        title: r.title,
        provider_org: r.provider_org,
        sourceUrl,
        links: pageCache.get(host) ?? [],
      });
      if (url && url !== r.application_url) {
        const { error: upErr } = await supabase.from("opportunities").update({ application_url: url }).eq("id", r.id);
        if (!upErr) fixed++;
      }
    }
    const more = generic.length === 20 || rows.length === 200;
    return { checked: generic.length, fixed, nextCursor: more ? lastChecked : null };
  });
