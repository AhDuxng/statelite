import { describe, expect, it } from 'vitest';
import type { PointCollection, PointProps } from '@/lib/snapshot';
import {
  latestSessions,
  outageSummary,
  parseTrendMetric,
  parseWindow,
  pingSummary,
  sessionsIn,
  sessionsPerNode,
  summarize,
  type PingSample,
} from '@/features/dashboard/lib/dashboardStats';

function collection(points: Partial<PointProps>[]): PointCollection {
  return {
    type: 'FeatureCollection',
    features: points.map((props, index) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [105.7, 21] },
      properties: { s: `s${index}`, t: '2026-12-10T00:00:00Z', n: 'sg1', dl: null, ul: null, rtt: null, c: 'VN', p: '01', ...props },
    })),
  };
}

const now = Date.parse('2026-12-11T12:00:00Z');

describe('parse helpers', () => {
  it('falls back to 30 days and download', () => {
    expect(parseWindow('7')).toBe('7');
    expect(parseWindow('365')).toBe('30');
    expect(parseWindow(undefined)).toBe('30');
    expect(parseTrendMetric('path')).toBe('path');
    expect(parseTrendMetric('x')).toBe('dl');
  });
});

describe('sessionsIn', () => {
  const data = collection([
    { s: 'old', t: '2026-11-01T00:00:00Z', dl: 100 },
    { s: 'new', t: '2026-12-11T06:00:00Z', dl: 300 },
    { s: 'mid', t: '2026-12-08T00:00:00Z', dl: 200 },
    { s: 'jp', t: '2026-12-11T07:00:00Z', c: 'JP', dl: 50 },
    { s: 'bad', t: 'not a date', dl: 1 },
    { s: 'day', t: '2026-12-11', dl: 400 },
  ]);

  it('keeps one country inside the window, oldest first', () => {
    expect(sessionsIn(data, 'VN', '1', now).map((s) => s.shareId)).toEqual(['day', 'new']);
    expect(sessionsIn(data, 'VN', '7', now).map((s) => s.shareId)).toEqual(['mid', 'day', 'new']);
    expect(sessionsIn(data, 'VN', 'all', now).map((s) => s.shareId)).toEqual(['old', 'mid', 'day', 'new']);
  });

  it('returns nothing without data', () => {
    expect(sessionsIn(null, 'VN', 'all', now)).toEqual([]);
  });
});

describe('summarize', () => {
  it('takes per-test medians and pairs PoP segments', () => {
    const sessions = sessionsIn(
      collection([
        { dl: 100, ul: 10, rtt: 60, pop: 40, acc: 20 },
        { dl: 300, ul: 30, rtt: 80, pop: 42, acc: 30 },
        { dl: 200, ul: null, rtt: 70, pop: 41, acc: null },
      ]),
      'VN',
      'all',
      now,
    );
    expect(summarize(sessions)).toEqual({ sessions: 3, dl: 200, ul: 20, rtt: 70, pathSessions: 2, acc: 25, pop: 41 });
  });

  it('is empty-safe', () => {
    expect(summarize([])).toEqual({ sessions: 0, dl: null, ul: null, rtt: null, pathSessions: 0, acc: null, pop: null });
  });
});

describe('lists', () => {
  const sessions = sessionsIn(
    collection([
      { s: 'a', t: '2026-12-09T00:00:00Z', n: 'sg1' },
      { s: 'b', t: '2026-12-10T00:00:00Z', n: 'hn1' },
      { s: 'c', t: '2026-12-11T00:00:00Z', n: 'sg1' },
    ]),
    'VN',
    'all',
    now,
  );

  it('lists newest first', () => {
    expect(latestSessions(sessions, 2).map((s) => s.shareId)).toEqual(['c', 'b']);
  });

  it('counts tests per server', () => {
    expect(sessionsPerNode(sessions)).toEqual({ sg1: 2, hn1: 1 });
  });
});

describe('pingSummary', () => {
  it('counts dropped samples', () => {
    expect(pingSummary([60, null, 70, 50])).toEqual({ last: 50, min: 50, median: 60, lossPct: 25, count: 4 });
    expect(pingSummary([null])).toEqual({ last: null, min: null, median: null, lossPct: 100, count: 1 });
    expect(pingSummary([])).toEqual({ last: null, min: null, median: null, lossPct: null, count: 0 });
  });
});

describe('outageSummary', () => {
  const second = 1000;
  const probes = (rtts: (number | null)[], resumedAt: number[] = []): PingSample[] =>
    rtts.map((rtt, index) => ({ sentAt: index * second, rtt, resumed: resumedAt.includes(index) }));

  it('reports nothing when every probe is answered', () => {
    expect(outageSummary(probes([60, 62, 61]), second)).toEqual({ count: 0, longestMs: null });
    expect(outageSummary([], second)).toEqual({ count: 0, longestMs: null });
  });

  it('measures a run from its first unanswered probe to the next answered one', () => {
    expect(outageSummary(probes([60, null, null, null, 61, null, 62]), second)).toEqual({ count: 2, longestMs: 3000 });
  });

  it('counts a run that is still open as one interval per probe', () => {
    expect(outageSummary(probes([60, null, null]), second)).toEqual({ count: 1, longestMs: 2000 });
  });

  it('does not join runs across a pause in probing', () => {
    const samples = probes([60, null, null, null, 61], [3]);
    samples[3]!.sentAt = 60 * second;
    samples[4]!.sentAt = 61 * second;
    expect(outageSummary(samples, second)).toEqual({ count: 2, longestMs: 2000 });
  });
});
