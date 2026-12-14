import { describe, expect, it } from 'vitest';
import { createLiveStore, liveUpdates, sparkPath } from '@/features/measure/lib/liveStore';

describe('liveUpdates', () => {
  it('routes throughput and RTT by phase', () => {
    expect(liveUpdates({ type: 'live', phase: 'download', t: 1, mbps: 300, rttMs: 80, jitterMs: 2, udpLossPct: 0.5 })).toEqual({
      dl: 300,
      rttLoaded: 80,
      jitter: 2,
      loss: 0.5,
    });
    expect(liveUpdates({ type: 'live', phase: 'idle', t: 1, mbps: 0, rttMs: 40 })).toEqual({ rttIdle: 40 });
  });
});

describe('createLiveStore', () => {
  it('keeps the last value of each metric across phases', () => {
    const store = createLiveStore();
    store.push({ type: 'live', phase: 'download', t: 1e6, mbps: 200, rttMs: 90 });
    store.push({ type: 'live', phase: 'upload', t: 2e6, mbps: 40, rttMs: 95 });
    expect(store.latest.values.dl).toBe(200);
    expect(store.latest.values.ul).toBe(40);
    expect(store.sparks.rttLoaded).toEqual([90, 95]);
  });
});

describe('sparkPath', () => {
  it('scales into the box', () => {
    expect(sparkPath([0, 10], 100, 20)).toBe('M0.0,20.0L100.0,0.0');
    expect(sparkPath([5], 100, 20)).toBe('');
  });
});
