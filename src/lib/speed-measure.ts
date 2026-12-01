/**
 * Browser-side bandwidth measurement used by the residence speed test.
 *
 * It mirrors how Speedtest-style tools measure a line: several parallel
 * connections, a short warm-up that is thrown away, and the throughput taken
 * from the fastest sustained one-second window rather than the whole run
 * (which would include TCP ramp-up and drag the number down).
 */

/** Where the bytes are pulled from. Cloudflare's global network lines up far
 *  more closely with Speedtest than our own single origin server does. */
export type SpeedServer = "cloudflare" | "residence";

const LOCAL_ENDPOINT = "/api/public/speedtest";
const CF_DOWN = "https://speed.cloudflare.com/__down";
const CF_UP = "https://speed.cloudflare.com/__up";

let server: SpeedServer = "cloudflare";

const downUrl = (bytes: number, tag: string) =>
  server === "cloudflare"
    ? `${CF_DOWN}?bytes=${bytes}&p=${tag}`
    : `${LOCAL_ENDPOINT}?bytes=${bytes}&p=${tag}`;

const upUrl = () => (server === "cloudflare" ? CF_UP : LOCAL_ENDPOINT);

/** True when Cloudflare's measurement network answers from this network. */
async function cloudflareReachable(): Promise<boolean> {
  try {
    const res = await fetch(`${CF_DOWN}?bytes=1000&p=probe-${Date.now()}`, { cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

export type SpeedSample = { t: number; mbps: number };

export type SpeedMeasurement = {
  downloadMbps: number;
  uploadMbps: number | null;
  latencyMs: number | null;
  jitterMs: number | null;
  packetLossPct: number | null;
  /** Diagnostics shown in the detailed breakdown. */
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  downloadStreams: number;
  uploadStreams: number;
  bytesDownloaded: number;
  bytesUploaded: number;
  downloadSamples: SpeedSample[];
  uploadSamples: SpeedSample[];
  /** Which measurement network the bytes came from. */
  server: SpeedServer;
};

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Throughput of the best sustained window, from cumulative byte samples. */
function bestWindowMbps(points: Array<{ t: number; bytes: number }>, windowMs = 1000): number {
  if (points.length < 2) return 0;
  let best = 0;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dt = points[j]!.t - points[i]!.t;
      if (dt < windowMs) continue;
      const mbps = ((points[j]!.bytes - points[i]!.bytes) * 8) / (dt / 1000) / 1_000_000;
      if (mbps > best) best = mbps;
      break; // first window of at least windowMs starting at i
    }
  }
  if (best === 0) {
    const dt = points[points.length - 1]!.t - points[0]!.t;
    const bytes = points[points.length - 1]!.bytes - points[0]!.bytes;
    if (dt > 0) best = (bytes * 8) / (dt / 1000) / 1_000_000;
  }
  return best;
}

async function measureLatency(): Promise<{
  latency: number | null;
  jitter: number | null;
  loss: number | null;
}> {
  const samples: number[] = [];
  const attempts = 8;
  for (let i = 0; i < attempts; i++) {
    const started = performance.now();
    try {
      await fetch(downUrl(1000, `${Date.now()}-${i}`), { cache: "no-store" });
      samples.push(performance.now() - started);
    } catch {
      /* dropped sample counts towards loss */
    }
  }
  if (samples.length === 0) return { latency: null, jitter: null, loss: 100 };
  // Discard the first (connection set-up) sample when we have enough.
  const useful = samples.length > 2 ? samples.slice(1) : samples;
  const sorted = [...useful].sort((a, b) => a - b);
  const latency = sorted[Math.floor(sorted.length / 2)]!;
  const jitter =
    useful.length > 1
      ? useful.slice(1).reduce((acc, v, i) => acc + Math.abs(v - useful[i]!), 0) / (useful.length - 1)
      : 0;
  return {
    latency: round1(latency),
    jitter: round1(jitter),
    loss: round1(((attempts - samples.length) / attempts) * 100),
  };
}

async function measureDownload(
  streams: number,
  durationMs: number,
  onTick: (mbps: number, pct: number) => void,
): Promise<{ mbps: number; bytes: number; samples: SpeedSample[] }> {
  const controller = new AbortController();
  const started = performance.now();
  let total = 0;
  const points: Array<{ t: number; bytes: number }> = [{ t: 0, bytes: 0 }];
  const samples: SpeedSample[] = [];

  const ticker = window.setInterval(() => {
    const t = performance.now() - started;
    points.push({ t, bytes: total });
    const prev = points[Math.max(0, points.length - 6)]!;
    const dt = t - prev.t;
    if (dt > 0) {
      const mbps = ((total - prev.bytes) * 8) / (dt / 1000) / 1_000_000;
      samples.push({ t: Math.round(t), mbps: round1(mbps) });
      onTick(mbps, Math.min(100, (t / durationMs) * 100));
    }
  }, 200);

  const pull = async (index: number) => {
    while (performance.now() - started < durationMs && !controller.signal.aborted) {
      try {
        const res = await fetch(
          downUrl(
            server === "cloudflare" ? 100 * 1000 * 1000 : 100 * 1024 * 1024,
            `${Date.now()}-${index}-${Math.random()}`,
          ),
          { cache: "no-store", signal: controller.signal },
        );
        const reader = res.body?.getReader();
        if (!reader) {
          total += (await res.arrayBuffer()).byteLength;
          continue;
        }
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value?.byteLength ?? 0;
          if (performance.now() - started >= durationMs) {
            await reader.cancel().catch(() => {});
            break;
          }
        }
      } catch {
        break;
      }
    }
  };

  await Promise.all(Array.from({ length: streams }, (_, i) => pull(i)));
  controller.abort();
  window.clearInterval(ticker);
  points.push({ t: performance.now() - started, bytes: total });

  // Ignore the ramp-up: only keep points after the first 1.2 seconds.
  const steady = points.filter((p) => p.t >= 1200);
  const mbps = bestWindowMbps(steady.length >= 2 ? steady : points);
  return { mbps, bytes: total, samples };
}

async function measureUpload(
  streams: number,
  durationMs: number,
  onTick: (mbps: number, pct: number) => void,
): Promise<{ mbps: number | null; bytes: number; samples: SpeedSample[] }> {
  const payload = new Uint8Array(4 * 1024 * 1024);
  crypto.getRandomValues(payload.subarray(0, 65_536));
  for (let o = 65_536; o < payload.length; o += 65_536) {
    payload.set(payload.subarray(0, Math.min(65_536, payload.length - o)), o);
  }

  const started = performance.now();
  let total = 0;
  const points: Array<{ t: number; bytes: number }> = [{ t: 0, bytes: 0 }];
  const samples: SpeedSample[] = [];
  let failed = 0;

  const push = async () => {
    while (performance.now() - started < durationMs) {
      try {
        await fetch(upUrl(), { method: "POST", body: payload, cache: "no-store" });
        total += payload.byteLength;
        const t = performance.now() - started;
        points.push({ t, bytes: total });
        const prev = points[Math.max(0, points.length - 4)]!;
        const dt = t - prev.t;
        if (dt > 0) {
          const mbps = ((total - prev.bytes) * 8) / (dt / 1000) / 1_000_000;
          samples.push({ t: Math.round(t), mbps: round1(mbps) });
          onTick(mbps, Math.min(100, (t / durationMs) * 100));
        }
      } catch {
        failed += 1;
        break;
      }
    }
  };

  await Promise.all(Array.from({ length: streams }, () => push()));
  if (total === 0) return { mbps: failed ? null : 0, bytes: 0, samples };

  const steady = points.filter((p) => p.t >= 1000);
  return {
    mbps: bestWindowMbps(steady.length >= 2 ? steady : points),
    bytes: total,
    samples,
  };
}

export type SpeedProgress = {
  phase: "latency" | "download" | "upload" | "done";
  pct: number;
  liveMbps: number | null;
};

export async function runSpeedMeasurement(
  onProgress: (p: SpeedProgress) => void,
  opts: {
    downloadStreams?: number;
    uploadStreams?: number;
    seconds?: number;
    server?: SpeedServer;
  } = {},
): Promise<SpeedMeasurement> {
  const downloadStreams = opts.downloadStreams ?? 6;
  const uploadStreams = opts.uploadStreams ?? 3;
  const seconds = opts.seconds ?? 8;
  const startedAt = new Date();
  const t0 = performance.now();

  const wanted = opts.server ?? "cloudflare";
  server = wanted === "cloudflare" && !(await cloudflareReachable()) ? "residence" : wanted;

  onProgress({ phase: "latency", pct: 2, liveMbps: null });
  const { latency, jitter, loss } = await measureLatency();

  onProgress({ phase: "download", pct: 8, liveMbps: null });
  const down = await measureDownload(downloadStreams, seconds * 1000, (mbps, pct) =>
    onProgress({ phase: "download", pct: 8 + pct * 0.55, liveMbps: round1(mbps) }),
  );

  onProgress({ phase: "upload", pct: 65, liveMbps: null });
  const up = await measureUpload(uploadStreams, Math.round(seconds * 0.75) * 1000, (mbps, pct) =>
    onProgress({ phase: "upload", pct: 65 + pct * 0.34, liveMbps: round1(mbps) }),
  );

  onProgress({ phase: "done", pct: 100, liveMbps: null });
  const finishedAt = new Date();

  return {
    downloadMbps: round1(down.mbps),
    uploadMbps: up.mbps == null ? null : round1(up.mbps),
    latencyMs: latency,
    jitterMs: jitter,
    packetLossPct: loss,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: Math.round(performance.now() - t0),
    downloadStreams,
    uploadStreams,
    bytesDownloaded: down.bytes,
    bytesUploaded: up.bytes,
    downloadSamples: down.samples,
    uploadSamples: up.samples,
    server,
  };
}
