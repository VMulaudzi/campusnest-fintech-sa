import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { chatWithBedrock } from "@/server/ai/bedrock.server";

export type FinderInput = {
  universityName: string;
  campusName?: string;
  roomType?: string;
  maxDistanceKm?: number;
  maxMonthlyBudget?: number;
  notes?: string;
};

export type FinderListing = {
  name: string;
  area: string;
  distance_km: number | null;
  room_types: string[];
  price_from: number | null;
  price_to: number | null;
  amenities: string[];
  summary: string;
  source: "managed" | "ai";
  accommodation_id?: string;
};

export const findAccommodations = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((d: FinderInput) => {
    if (!d.universityName || d.universityName.trim().length < 2) {
      throw new Error("Please choose a university.");
    }
    return d;
  })
  .handler(async ({ data }) => {
    const { createClient } = await import("@supabase/supabase-js");
    const key = process.env.SUPABASE_PUBLISHABLE_KEY!;
    const supabasePublic = createClient(process.env.SUPABASE_URL!, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input: RequestInfo | URL, init?: RequestInit) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });

    // 1. Managed stock first (accredited residences already on the platform).
    const managed: FinderListing[] = [];
    try {
      const { data: rows } = await supabasePublic
        .from("accommodations_public")
        .select(
          "id, name, address, distance_from_campus_km, accreditation_status, has_wifi, has_backup_power, has_study_areas, has_security_24_7, has_daily_meals, has_transport_service, campus:campuses(name, institution)",
        )
        .eq("accreditation_status", "accredited")
        .limit(50);
      for (const r of (rows ?? []) as Array<Record<string, unknown>>) {
        const campus = r.campus as { name?: string; institution?: string } | null;
        const inst = `${campus?.institution ?? ""} ${campus?.name ?? ""}`.toLowerCase();
        if (!inst.includes(data.universityName.toLowerCase().split(" ")[0])) continue;
        const dist = r.distance_from_campus_km as number | null;
        if (data.maxDistanceKm && dist && dist > data.maxDistanceKm) continue;
        managed.push({
          name: String(r.name),
          area: String(r.address ?? campus?.name ?? ""),
          distance_km: dist,
          room_types: [],
          price_from: null,
          price_to: null,
          amenities: [
            r.has_wifi ? "Wi-Fi" : null,
            r.has_backup_power ? "Backup power" : null,
            r.has_study_areas ? "Study areas" : null,
            r.has_security_24_7 ? "24/7 security" : null,
            r.has_daily_meals ? "Daily meals" : null,
            r.has_transport_service ? "Transport" : null,
          ].filter(Boolean) as string[],
          summary: "Accredited residence managed on Grow-Link — apply through the student portal.",
          source: "managed",
          accommodation_id: String(r.id),
        });
      }
    } catch {
      // managed lookup is best-effort
    }

    // 2. automatically generated suggestions for the same campus.
    let ai: FinderListing[] = [];
    try {
      const raw = (await chatWithBedrock({
        system:
          "You are a South African student accommodation research assistant. Given a university, campus and student preferences, suggest realistic private student accommodation options in the surrounding suburbs. Return ONLY minified JSON of the shape {\"listings\":[{\"name\":string,\"area\":string,\"distance_km\":number,\"room_types\":string[],\"price_from\":number,\"price_to\":number,\"amenities\":string[],\"summary\":string}]}. Give 6 listings. Prices are monthly rands. Never invent contact details.",
        messages: [{ role: "user", content: JSON.stringify(data) }],
      })).trim().replace(/^```(?:json)?/i, "").replace(/```$/, "");
      const first = raw.indexOf("{");
      const last = raw.lastIndexOf("}");
      const parsed = JSON.parse(first >= 0 && last > first ? raw.slice(first, last + 1) : raw) as {
        listings?: Array<Omit<FinderListing, "source">>;
      };
      ai = (parsed.listings ?? []).map((l) => ({
        ...l,
        room_types: l.room_types ?? [],
        amenities: l.amenities ?? [],
        source: "ai" as const,
      }));
    } catch {
      ai = [];
    }

    const listings = [...managed, ...ai];

    // 3. Log the search for staff follow-up (best effort).
    try {
      const { error: logError } = await supabasePublic.from("accommodation_search_requests").insert({
        university_name: data.universityName,
        campus_name: data.campusName ?? null,
        room_type: data.roomType ?? null,
        max_distance_km: data.maxDistanceKm ?? null,
        max_monthly_budget: data.maxMonthlyBudget ?? null,
        extra_notes: data.notes ?? null,
        results: listings,
      });
      if (logError) {
        const { reportSearchPermissionDenied } = await import("@/lib/security-alerts.server");
        await reportSearchPermissionDenied({
          surface: "accommodation_search_requests",
          path: "/living/find",
          error: logError,
          details: { university: data.universityName },
        });
      }
    } catch {
      // ignore
    }


    return { listings, managedCount: managed.length, aiCount: ai.length };
  });
