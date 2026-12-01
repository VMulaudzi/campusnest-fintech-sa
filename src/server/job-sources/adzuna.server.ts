export type AdzunaListing = {
  id: string;
  title: string;
  description: string;
  redirect_url: string;
  location?: { display_name?: string };
  company?: { display_name?: string };
  created?: string;
};

export async function searchAdzuna(input: {
  what?: string;
  country?: string;
  page?: number;
  resultsPerPage?: number;
}) {
  const appId = process.env.ADZUNA_APP_ID;
  const appKey = process.env.ADZUNA_APP_KEY;
  if (!appId || !appKey) throw new Error("Required platform configuration is missing: ADZUNA credentials");
  const country = input.country ?? "za";
  const page = input.page ?? 1;
  const params = new URLSearchParams({
    app_id: appId,
    app_key: appKey,
    results_per_page: String(input.resultsPerPage ?? 20),
  });
  if (input.what) params.set("what", input.what);
  const response = await fetch(
    `https://api.adzuna.com/v1/api/jobs/${encodeURIComponent(country)}/search/${page}?${params}`,
    { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) },
  );
  if (!response.ok) {
    throw new Error(`Adzuna rejected the request (${response.status})`);
  }
  const payload = await response.json() as { results?: AdzunaListing[]; count?: number };
  return { listings: payload.results ?? [], count: payload.count ?? 0 };
}
