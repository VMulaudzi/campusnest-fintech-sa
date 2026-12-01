import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";

/** Returns the visitor's 2-letter country code from the edge (no IP stored). */
export const getVisitorCountry = createServerFn({ method: "GET" }).handler(async () => {
  const c = getRequestHeader("cf-ipcountry") ?? null;
  return { country: c && /^[A-Z]{2}$/.test(c) && c !== "XX" ? c : null };
});
