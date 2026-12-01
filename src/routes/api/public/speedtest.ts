import { createFileRoute } from "@tanstack/react-router";

/**
 * Bandwidth probe used by the in-app residence speed test.
 * GET  — streams incompressible bytes (download measurement). The client opens
 *        several of these at once and stops reading when its timer is done.
 * POST — swallows the uploaded body and reports its size (upload measurement).
 * No user data is read or written here, so it is safe as a public endpoint.
 */
const MAX_BYTES = 200 * 1024 * 1024;
const CHUNK_SIZE = 256 * 1024;

const noStore = {
  "cache-control": "no-store, no-cache, must-revalidate",
  "content-type": "application/octet-stream",
  "access-control-allow-origin": "*",
} as const;

export const Route = createFileRoute("/api/public/speedtest")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const requested = Number(url.searchParams.get("bytes") ?? 1_000_000);
        const size = Math.min(
          MAX_BYTES,
          Math.max(1_000, Number.isFinite(requested) ? requested : 1_000_000),
        );

        // Random bytes so intermediate proxies cannot compress the payload.
        const chunk = new Uint8Array(Math.min(CHUNK_SIZE, size));
        crypto.getRandomValues(chunk.subarray(0, Math.min(chunk.length, 65_536)));
        for (let o = 65_536; o < chunk.length; o += 65_536) {
          chunk.set(chunk.subarray(0, Math.min(65_536, chunk.length - o)), o);
        }

        let sent = 0;
        const body = new ReadableStream<Uint8Array>({
          pull(controller) {
            if (sent >= size) {
              controller.close();
              return;
            }
            const next = Math.min(chunk.length, size - sent);
            controller.enqueue(next === chunk.length ? chunk : chunk.subarray(0, next));
            sent += next;
          },
        });

        return new Response(body, {
          headers: { ...noStore, "content-length": String(size) },
        });
      },
      POST: async ({ request }) => {
        let bytes = 0;
        const reader = request.body?.getReader();
        if (reader) {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            bytes += value?.byteLength ?? 0;
          }
        } else {
          bytes = (await request.arrayBuffer()).byteLength;
        }
        return new Response(JSON.stringify({ bytes }), {
          headers: {
            "cache-control": "no-store",
            "content-type": "application/json",
            "access-control-allow-origin": "*",
          },
        });
      },
    },
  },
});
