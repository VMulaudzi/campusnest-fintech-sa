export type GeocodeResponse = {
  status?: string;
  results?: Array<{ geometry?: { location?: { lat: number; lng: number } } }>;
};

/** Geocode a street address via the Google Maps Geocoding API (server key). */
export async function geocodeAddress(address: string): Promise<GeocodeResponse> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) {
    throw new Error("Required platform configuration is missing: GOOGLE_MAPS_API_KEY");
  }
  const res = await fetch(
    `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${encodeURIComponent(key)}`,
    { signal: AbortSignal.timeout(15_000) },
  );
  if (!res.ok) {
    throw new Error(`Google Maps rejected the request (${res.status})`);
  }
  return (await res.json()) as GeocodeResponse;
}
