import type { ChartArea, ChartMetric, Charts } from '@statelite/api-client/types';

export type ChartKind = 'hist' | 'cdf' | 'time' | 'hour' | 'box';
export type ChartPeriod = Charts['period'];
export type ScopeGroup = 'me' | 'province' | 'country';

export const chartMetrics: ChartMetric[] = ['dl', 'ul', 'rtt', 'rttDl', 'jitter'];
export const chartKinds: ChartKind[] = ['hist', 'cdf', 'time', 'hour', 'box'];
export const chartPeriods: ChartPeriod[] = ['7d', '30d', 'all'];

export const homeCountry = 'VN';

export interface ChartState {
  scope: string;
  metric: ChartMetric;
  kind: ChartKind;
  period: ChartPeriod;
}

export function parseChartState(query: Record<string, string | string[] | undefined>, defaultScope: string): ChartState {
  const scope = typeof query.s === 'string' && /^(me|[A-Z]{2}|[0-9]{2})$/.test(query.s) ? query.s : defaultScope;
  return {
    scope,
    metric: chartMetrics.find((item) => item === query.m) ?? 'dl',
    kind: chartKinds.find((item) => item === query.c) ?? 'hist',
    period: chartPeriods.find((item) => item === query.p) ?? 'all',
  };
}

export function chartQueryString(state: ChartState): string {
  return new URLSearchParams({ s: state.scope, m: state.metric, c: state.kind, p: state.period }).toString();
}

export function scopeGroup(scope: string): ScopeGroup {
  if (scope === 'me') return 'me';
  return /^[0-9]/.test(scope) ? 'province' : 'country';
}

export function busiestArea(areas: ChartArea[]): string | null {
  return areas.reduce<ChartArea | null>((best, area) => (best === null || area.nSessions > best.nSessions ? area : best), null)?.code ?? null;
}

// Vietnam, then the areas with data, then the ones that cannot be chosen yet.
export function areaOptions(areas: ChartArea[], locale: string): ChartArea[] {
  const name = (area: ChartArea) => (locale === 'vi' ? area.nameVi : area.nameEn);
  const rank = (area: ChartArea) => (area.code === homeCountry ? 0 : area.nSessions > 0 ? 1 : 2);
  return areas.slice().sort((a, b) => rank(a) - rank(b) || name(a).localeCompare(name(b), locale));
}

export function isSpeed(metric: ChartMetric): boolean {
  return metric === 'dl' || metric === 'ul';
}
