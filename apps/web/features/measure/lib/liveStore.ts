import type { LiveMessage, PhaseName } from '@statelite/engine/protocol';

export interface LiveSnapshot {
  phase: PhaseName | null;
  mbps: number | null;
  rttIdleMs: number | null;
  rttLoadedMs: number | null;
  elapsedS: number;
}

export interface LiveStore {
  times: number[];
  throughput: (number | null)[];
  rtt: (number | null)[];
  latest: LiveSnapshot;
  push: (live: LiveMessage) => void;
  reset: () => void;
  subscribe: (listener: () => void) => () => void;
}

export function createLiveStore(): LiveStore {
  const listeners = new Set<() => void>();
  const store: LiveStore = {
    times: [],
    throughput: [],
    rtt: [],
    latest: { phase: null, mbps: null, rttIdleMs: null, rttLoadedMs: null, elapsedS: 0 },
    push: (live) => {
      const seconds = live.t / 1e6;
      store.times.push(seconds);
      const loaded = live.phase === 'download' || live.phase === 'upload';
      store.throughput.push(loaded ? live.mbps : null);
      store.rtt.push(live.rttMs);
      store.latest = {
        phase: live.phase,
        mbps: loaded ? live.mbps : store.latest.mbps,
        rttIdleMs: live.phase === 'idle' && live.rttMs !== null ? live.rttMs : store.latest.rttIdleMs,
        rttLoadedMs: loaded && live.rttMs !== null ? live.rttMs : store.latest.rttLoadedMs,
        elapsedS: seconds,
      };
      for (const listener of listeners) listener();
    },
    reset: () => {
      store.times = [];
      store.throughput = [];
      store.rtt = [];
      store.latest = { phase: null, mbps: null, rttIdleMs: null, rttLoadedMs: null, elapsedS: 0 };
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return store;
}
