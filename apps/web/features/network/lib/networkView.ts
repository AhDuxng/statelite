import type { NetworkChange, NetworkPrefix } from '@statelite/api-client/types';

export interface NetworkSummary {
  ipv4: number;
  ipv6: number;
  pops: string[];
  places: number;
}

export function summarizeNetwork(prefixes: NetworkPrefix[]): NetworkSummary {
  const pops = new Set<string>();
  const places = new Set<string>();
  for (const prefix of prefixes) {
    if (prefix.pop) pops.add(prefix.pop);
    if (prefix.city) places.add(prefix.city);
  }
  return {
    ipv4: prefixes.filter((prefix) => prefix.family === 4).length,
    ipv6: prefixes.filter((prefix) => prefix.family === 6).length,
    pops: [...pops].sort(),
    places: places.size,
  };
}

export interface PlaceGroup {
  place: string | null;
  pops: string[];
  prefixes: NetworkPrefix[];
}

export function groupByPlace(prefixes: NetworkPrefix[]): PlaceGroup[] {
  const groups = new Map<string, NetworkPrefix[]>();
  for (const prefix of prefixes) {
    const key = placeLabel(prefix.city, prefix.region) ?? '';
    groups.set(key, [...(groups.get(key) ?? []), prefix]);
  }
  return [...groups]
    .map(([key, items]) => ({
      place: key || null,
      pops: [...new Set(items.flatMap((item) => (item.pop ? [item.pop] : [])))].sort(),
      prefixes: items,
    }))
    .sort((a, b) => Number(a.place === null) - Number(b.place === null) || b.prefixes.length - a.prefixes.length || (a.place ?? '').localeCompare(b.place ?? ''));
}

export interface ChangeDay {
  day: string;
  changes: NetworkChange[];
}

export function groupByDay(changes: NetworkChange[], dayOf: (iso: string) => string): ChangeDay[] {
  const days: ChangeDay[] = [];
  for (const change of changes) {
    const day = dayOf(change.observedAt);
    const current = days.at(-1);
    if (current?.day === day) current.changes.push(change);
    else days.push({ day, changes: [change] });
  }
  return days;
}

export function splitRecent<T extends { changes: unknown[] }>(days: T[], atLeast: number): { recent: T[]; older: T[] } {
  let shown = 0;
  let cut = 0;
  while (cut < days.length && shown < atLeast) {
    shown += days[cut]!.changes.length;
    cut += 1;
  }
  return { recent: days.slice(0, cut), older: days.slice(cut) };
}

export function placeLabel(city: string | null | undefined, region: string | null | undefined): string | null {
  const parts = [city, region].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(', ') : null;
}
