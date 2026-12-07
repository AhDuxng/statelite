const tickMs = 50;

export interface LoopDelayMonitor {
  takeP95: () => number | null;
  stop: () => void;
}

export function startLoopDelayMonitor(): LoopDelayMonitor {
  let delays: number[] = [];
  let expected = performance.now() + tickMs;
  const timer = setInterval(() => {
    const now = performance.now();
    delays.push(Math.max(0, now - expected));
    expected = now + tickMs;
  }, tickMs);

  return {
    takeP95: () => {
      const sorted = delays.slice().sort((a, b) => a - b);
      delays = [];
      return quantileR7(sorted, 0.95);
    },
    stop: () => clearInterval(timer),
  };
}

export function quantileR7(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const h = (sorted.length - 1) * p;
  const lower = Math.floor(h);
  const upper = Math.ceil(h);
  const low = sorted[lower] ?? 0;
  const high = sorted[upper] ?? low;
  return low + (h - lower) * (high - low);
}
