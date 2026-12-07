import type { BrowsePayload, PageManifest } from './protocol';

const maxConcurrent = 6;

export function pageBase(httpBase: string, token: string): string {
  return `${httpBase}/v1/page/${encodeURIComponent(token)}`;
}

export async function fetchManifest(httpBase: string, token: string, signal: AbortSignal): Promise<PageManifest> {
  const response = await fetch(`${pageBase(httpBase, token)}/manifest.json`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`manifest ${response.status}`);
  return (await response.json()) as PageManifest;
}

async function runPool(urls: string[], signal: AbortSignal): Promise<number> {
  let next = 0;
  let bytes = 0;
  async function worker() {
    while (next < urls.length) {
      const url = urls[next++];
      if (!url) continue;
      const response = await fetch(url, { cache: 'no-store', signal });
      bytes += (await response.arrayBuffer()).byteLength;
    }
  }
  await Promise.all(Array.from({ length: Math.min(maxConcurrent, urls.length) }, worker));
  return bytes;
}

export function resourceSpanMs(entries: PerformanceEntry[], runTag: string): number | null {
  const matching = entries.filter((entry) => entry.name.includes(runTag)) as PerformanceResourceTiming[];
  if (matching.length === 0) return null;
  let start = Infinity;
  let end = -Infinity;
  for (const entry of matching) {
    start = Math.min(start, entry.startTime);
    end = Math.max(end, entry.responseEnd > 0 ? entry.responseEnd : entry.startTime + entry.duration);
  }
  return end > start ? end - start : null;
}

function resourceEntries(): PerformanceEntry[] {
  if (typeof performance.getEntriesByType !== 'function') return [];
  return performance.getEntriesByType('resource');
}

export async function runBrowseTest(
  httpBase: string,
  token: string,
  runs: number,
  signal: AbortSignal,
): Promise<BrowsePayload> {
  const manifest = await fetchManifest(httpBase, token, signal);
  if (typeof performance.setResourceTimingBufferSize === 'function') {
    performance.setResourceTimingBufferSize(1000);
  }
  const runsMs: number[] = [];
  let bytes = 0;
  for (let run = 0; run < runs; run++) {
    const runTag = `r=${run}-${Math.random().toString(36).slice(2, 10)}`;
    const urls = manifest.objects.map(
      (object) => `${pageBase(httpBase, token)}/obj/${encodeURIComponent(object.name)}?${runTag}`,
    );
    const started = performance.now();
    bytes = await runPool(urls, signal);
    const fallbackMs = performance.now() - started;
    const spanMs = resourceSpanMs(resourceEntries(), runTag);
    runsMs.push(spanMs ?? fallbackMs);
    if (typeof performance.clearResourceTimings === 'function') performance.clearResourceTimings();
  }
  return { runsMs, objects: manifest.count, bytes };
}
