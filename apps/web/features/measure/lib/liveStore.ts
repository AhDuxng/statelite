import type { LiveMessage, PhaseName } from '@statelite/engine/protocol';

export type LiveMetric = 'dl' | 'ul' | 'rttIdle' | 'rttLoaded' | 'jitter' | 'loss';

export const liveMetrics: LiveMetric[] = ['dl', 'ul', 'rttIdle', 'rttLoaded', 'jitter', 'loss'];

const sparkPoints = 120;

export interface LiveSnapshot {
  phase: PhaseName | null;
  mbps: number | null;
  rttIdleMs: number | null;
  rttLoadedMs: number | null;
  elapsedS: number;
  values: Record<LiveMetric, number | null>;
}

export interface LiveStore {
  times: number[];
  throughput: (number | null)[];
  rtt: (number | null)[];
  sparks: Record<LiveMetric, number[]>;
  latest: LiveSnapshot;
  push: (live: LiveMessage) => void;
  reset: () => void;
  subscribe: (listener: () => void) => () => void;
}

function emptyValues(): Record<LiveMetric, number | null> {
  return { dl: null, ul: null, rttIdle: null, rttLoaded: null, jitter: null, loss: null };
}

function emptySparks(): Record<LiveMetric, number[]> {
  return { dl: [], ul: [], rttIdle: [], rttLoaded: [], jitter: [], loss: [] };
}

function emptySnapshot(): LiveSnapshot {
  return { phase: null, mbps: null, rttIdleMs: null, rttLoadedMs: null, elapsedS: 0, values: emptyValues() };
}

export function liveUpdates(live: LiveMessage): Partial<Record<LiveMetric, number>> {
  const out: Partial<Record<LiveMetric, number>> = {};
  const loaded = live.phase === 'download' || live.phase === 'upload';
  if (live.phase === 'download' && live.mbps > 0) out.dl = live.mbps;
  if (live.phase === 'upload' && live.mbps > 0) out.ul = live.mbps;
  if (live.rttMs !== null) out[loaded ? 'rttLoaded' : 'rttIdle'] = live.rttMs;
  if (live.jitterMs != null) out.jitter = live.jitterMs;
  if (live.udpLossPct != null) out.loss = live.udpLossPct;
  return out;
}

export function createLiveStore(): LiveStore {
  const listeners = new Set<() => void>();
  const store: LiveStore = {
    times: [],
    throughput: [],
    rtt: [],
    sparks: emptySparks(),
    latest: emptySnapshot(),
    push: (live) => {
      const seconds = live.t / 1e6;
      store.times.push(seconds);
      const loaded = live.phase === 'download' || live.phase === 'upload';
      store.throughput.push(loaded ? live.mbps : null);
      store.rtt.push(live.rttMs);
      const values = { ...store.latest.values };
      for (const [metric, value] of Object.entries(liveUpdates(live)) as [LiveMetric, number][]) {
        values[metric] = value;
        const spark = store.sparks[metric];
        spark.push(value);
        if (spark.length > sparkPoints) spark.shift();
      }
      store.latest = {
        phase: live.phase,
        mbps: loaded ? live.mbps : store.latest.mbps,
        rttIdleMs: values.rttIdle,
        rttLoadedMs: values.rttLoaded,
        elapsedS: seconds,
        values,
      };
      for (const listener of listeners) listener();
    },
    reset: () => {
      store.times = [];
      store.throughput = [];
      store.rtt = [];
      store.sparks = emptySparks();
      store.latest = emptySnapshot();
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return store;
}

export function sparkPath(values: number[], width: number, height: number): string {
  if (values.length < 2) return '';
  let low = Infinity;
  let high = -Infinity;
  for (const value of values) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  const span = high - low || 1;
  const step = width / (values.length - 1);
  return values
    .map((value, index) => `${index === 0 ? 'M' : 'L'}${(index * step).toFixed(1)},${(height - ((value - low) / span) * height).toFixed(1)}`)
    .join('');
}
