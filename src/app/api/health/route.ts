import { getHealthStatus } from "@/server/platform/health";

// Read configuration on every request, never at build time.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(getHealthStatus("nextjs"));
}
