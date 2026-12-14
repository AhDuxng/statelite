import { describe, expect, it } from 'vitest';
import { effectiveMode, median } from '@/features/measure/lib/modes';
import { createLiveStore } from '@/features/measure/lib/liveStore';

describe('modes', () => {
  it('lets the URL test override the chooser', () => {
    expect(effectiveMode('full', null)).toBe('full');
    expect(effectiveMode('full', 'upload')).toBe('upload');
  });

  it('computes the median of pings', () => {
    expect(median([40, 10, 30, 20, 50])).toBe(30);
    expect(median([10, 20])).toBe(15);
    expect(median([])).toBeNull();
  });
});

describe('live store', () => {
  it('keeps idle and loaded RTT separately', () => {
    const store = createLiveStore();
    let notified = 0;
    store.subscribe(() => {
      notified += 1;
    });
    store.push({ type: 'live', phase: 'idle', t: 1_000_000, mbps: 0, rttMs: 30 });
    store.push({ type: 'live', phase: 'download', t: 7_000_000, mbps: 120, rttMs: 70 });
    expect(store.latest).toMatchObject({ phase: 'download', mbps: 120, rttIdleMs: 30, rttLoadedMs: 70, elapsedS: 7 });
    expect(store.throughput).toEqual([null, 120]);
    expect(notified).toBe(2);
  });
});
