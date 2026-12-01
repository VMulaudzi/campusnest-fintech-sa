/**
 * Core opportunity scraping logic, shared by the admin server functions and the
 * scheduled cron endpoint. Server-only (filename is blocked from client bundles).
 */
import { CAREER_FIELD_LABELS, OPPORTUNITY_TYPE_VALUES } from "@/lib/nexus-fields";
import type { LinkCandidate } from "@/lib/opportunity-links";
import { fetchPageLinks, findListingUrl } from "@/server/nexus/opportunity-links.server";
import { chatWithBedrock } from "@/server/ai/bedrock.server";

export const VALID_TYPES = OPPORTUNITY_TYPE_VALUES;

type ScrapedOpportunity = {
  title: string;
  provider_org?: string;
  type?: string;
  sector?: string;
  province?: string;
  description?: string;
  application_url?: string;
  closes_at?: string | null;
};

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export async function extractWithAI(
  sourceName: string,
  url: string,
  text: string,
  defaultType: string,
  links: LinkCandidate[] = [],
): Promise<ScrapedOpportunity[]> {
  const raw = (await chatWithBedrock({
    system:
      "You extract South African student and graduate opportunities (bursaries, scholarships, internships, learnerships, apprenticeships, skills programmes, work placements, graduate programmes, jobs, fellowships, volunteering and entrepreneurship funds) from scraped webpage text. Include every field — teaching, social work, law, health, public service, technical, vocational, TVET and artisan trades — not only business and tech. " +
      `Return ONLY minified JSON of the form {"items":[{"title","provider_org","type","sector","province","description","application_url","closes_at"}]}. ` +
      `"type" must be one of: ${VALID_TYPES.join(", ")}. "sector" should be the closest of: ${CAREER_FIELD_LABELS.join("; ")}. "closes_at" is ISO date or null. ` +
      `"application_url" MUST be copied exactly from the LINKS list and must be the page for that one listing (never the home page, a search page or a category page); use null if no link is for that listing. Max 20 items. Skip navigation/marketing noise. No markdown.`,
    messages: [
      {
        role: "user",
        content:
          `Source: ${sourceName} (${url})\nDefault type if unclear: ${defaultType}\n\nLINKS (text | url):\n` +
          links.slice(0, 400).map((l) => `${l.text} | ${l.url}`).join("\n").slice(0, 30000) +
          `\n\nPAGE TEXT:\n${text.slice(0, 30000)}`,
      },
    ],
  }))
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  const parsed = JSON.parse(first >= 0 && last > first ? raw.slice(first, last + 1) : raw) as {
    items?: ScrapedOpportunity[];
  };
  return parsed.items ?? [];
}

type AnyClient = {
  from: (t: string) => any;
};

/** Scrape a single source row and stage new listings as inactive drafts. */
export async function scrapeOneSource(
  supabase: AnyClient,
  source: {
    id: string;
    name: string;
    url: string;
    default_type: string;
  },
  postedBy: string | null,
) {
  const { data: run } = await supabase
    .from("opportunity_scrape_runs")
    .insert({ source_id: source.id, status: "running" })
    .select("id")
    .single();

  const finish = async (patch: Record<string, unknown>) => {
    if (run?.id) {
      await supabase
        .from("opportunity_scrape_runs")
        .update({ ...patch, finished_at: new Date().toISOString() })
        .eq("id", run.id);
    }
  };

  try {
    const page = await fetchPageLinks(source.url);
    const text = htmlToText(page.html);
    if (text.length < 200) throw new Error("Source returned no readable content");

    const items = await extractWithAI(source.name, source.url, text, source.default_type, page.links);

    let created = 0;
    for (const item of items) {
      if (!item.title) continue;
      const { data: existing } = await supabase
        .from("opportunities")
        .select("id")
        .eq("title", item.title)
        .limit(1);
      if (existing && existing.length > 0) continue;

      // Apply must open this listing's own page, not the directory it came from.
      const applicationUrl = await findListingUrl({
        title: item.title,
        provider_org: item.provider_org ?? null,
        proposedUrl: item.application_url ?? null,
        sourceUrl: source.url,
        links: page.links,
      });

      const { error } = await supabase.from("opportunities").insert({
        title: item.title.slice(0, 300),
        provider_org: item.provider_org?.slice(0, 200) ?? source.name,
        type: VALID_TYPES.includes(item.type ?? "") ? item.type : source.default_type,
        sector: item.sector?.slice(0, 120) ?? null,
        province: item.province?.slice(0, 60) ?? null,
        description: item.description?.slice(0, 4000) ?? null,
        application_url: applicationUrl?.slice(0, 500) ?? null,
        closes_at: item.closes_at || null,
        is_active: false, // staged as a draft for review
        source: "ai_curated",
        posted_by: postedBy,
      });
      if (!error) created++;
    }

    await supabase
      .from("opportunity_sources")
      .update({ last_scraped_at: new Date().toISOString() })
      .eq("id", source.id);

    await finish({ status: "completed", found_count: items.length, created_count: created });
    return { sourceId: source.id, name: source.name, found: items.length, created };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Scrape failed";
    await finish({ status: "failed", error: message.slice(0, 500) });
    return { sourceId: source.id, name: source.name, error: message.slice(0, 300) };
  }
}

/**
 * Scrape every active source that is due (never scraped, or last scraped more
 * than `minIntervalMinutes` ago). Returns a per-source summary.
 */
export async function scrapeDueSources(
  supabase: AnyClient,
  opts: { minIntervalMinutes?: number; limit?: number; postedBy?: string | null } = {},
) {
  const minInterval = opts.minIntervalMinutes ?? 55;
  const limit = opts.limit ?? 5;
  const cutoff = new Date(Date.now() - minInterval * 60_000).toISOString();

  const { data: sources, error } = await supabase
    .from("opportunity_sources")
    .select("id, name, url, default_type, last_scraped_at")
    .eq("is_active", true)
    .or(`last_scraped_at.is.null,last_scraped_at.lt.${cutoff}`)
    .order("last_scraped_at", { ascending: true, nullsFirst: true })
    .limit(limit);
  if (error) throw error;

  const results = [];
  for (const source of sources ?? []) {
    results.push(await scrapeOneSource(supabase, source, opts.postedBy ?? null));
  }
  return results;
}
