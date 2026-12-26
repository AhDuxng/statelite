import type { PointCollection } from '@/lib/snapshot';
import { median } from '@/features/measure/lib/modes';

export type DashboardWindow = '1' | '7' | '30' | 'all';
export type TrendMetric = 'dl' | 'ul' | 'rtt' | 'path';

export const dashboardWindows: DashboardWindow[] = ['1', '7', '30', 'all'];
export const trendMetrics: TrendMetric[] = ['dl', 'ul', 'rtt', 'path'];

export function parseWindow(value: unknown): DashboardWindow {
  return dashboardWindows.find((item) => item === value) ?? '30';
}

export function parseTrendMetric(value: unknown): TrendMetric {
  return trendMetrics.find((item) => item === value) ?? 'dl';
}

export interface DashboardSession {
  shareId: string;
  time: number;
  dateOnly: boolean;
  node: string;
  country: string;
  province: string | null;
  dl: number | null;
  ul: number | null;
  rtt: number | null;
  pop: number | null;
  acc: number | null;
}

export function sessionsIn(collection: PointCollection | null, country: string, window: DashboardWindow, now: number): DashboardSession[] {
  if (!collection) return [];
  const since = window === 'all' ? Number.NEGATIVE_INFINITY : now - Number(window) * 86_400_000;
  return collection.features
    .map(({ properties: p }) => ({
      shareId: p.s,
      time: Date.parse(p.t),
      dateOnly: p.t.length === 10,
      node: p.n,
      country: p.c,
      province: p.p,
      dl: p.dl,
      ul: p.ul,
      rtt: p.rtt,
      pop: p.pop ?? null,
      acc: p.acc ?? null,
    }))
    .filter((session) => session.country === country && Number.isFinite(session.time) && session.time >= since)
    .sort((a, b) => a.time - b.time);
}

export interface DashboardSummary {
  sessions: number;
  dl: number | null;
  ul: number | null;
  rtt: number | null;
  pathSessions: number;
  acc: number | null;
  pop: number | null;
}

function numbers(values: (number | null)[]): number[] {
  return values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
}

export function summarize(sessions: DashboardSession[]): DashboardSummary {
  const paths = sessions.filter((session) => session.pop != null && session.acc != null);
  return {
    sessions: sessions.length,
    dl: median(numbers(sessions.map((session) => session.dl))),
    ul: median(numbers(sessions.map((session) => session.ul))),
    rtt: median(numbers(sessions.map((session) => session.rtt))),
    pathSessions: paths.length,
    acc: median(numbers(paths.map((session) => session.acc))),
    pop: median(numbers(paths.map((session) => session.pop))),
  };
}

export function latestSessions(sessions: DashboardSession[], limit: number): DashboardSession[] {
  return sessions.slice(-limit).reverse();
}

export function sessionsPerNode(sessions: DashboardSession[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const session of sessions) counts[session.node] = (counts[session.node] ?? 0) + 1;
  return counts;
}

export interface PingSummary {
  last: number | null;
  min: number | null;
  median: number | null;
  lossPct: number | null;
  count: number;
}

export function pingSummary(samples: (number | null)[]): PingSummary {
  const ok = numbers(samples);
  return {
    last: samples.length > 0 ? (samples[samples.length - 1] ?? null) : null,
    min: ok.length > 0 ? Math.min(...ok) : null,
    median: median(ok),
    lossPct: samples.length > 0 ? ((samples.length - ok.length) / samples.length) * 100 : null,
    count: samples.length,
  };
}

export interface PingSample {
  sentAt: number;
  rtt: number | null;
  resumed: boolean;
}

export interface OutageSummary {
  count: number;
  longestMs: number | null;
}

export function outageSummary(samples: PingSample[], intervalMs: number): OutageSummary {
  const runs: number[] = [];
  let startedAt: number | null = null;
  let lastFailedAt = 0;
  for (const sample of samples) {
    if (startedAt !== null && (sample.resumed || sample.rtt !== null)) {
      runs.push((sample.resumed ? lastFailedAt + intervalMs : sample.sentAt) - startedAt);
      startedAt = null;
    }
    if (sample.rtt === null) {
      startedAt ??= sample.sentAt;
      lastFailedAt = sample.sentAt;
    }
  }
  if (startedAt !== null) runs.push(lastFailedAt + intervalMs - startedAt);
  return { count: runs.length, longestMs: runs.length > 0 ? Math.max(...runs) : null };
}
