import { describe, expect, it } from 'vitest';
import type { NetworkChange, NetworkPrefix } from '@statelite/api-client/types';
import { groupByDay, groupByPlace, placeLabel, splitRecent, summarizeNetwork } from '@/features/network/lib/networkView';

function prefix(value: Partial<NetworkPrefix> & { prefix: string }): NetworkPrefix {
  return { family: value.prefix.includes(':') ? 6 : 4, baseline: false, ...value };
}

function change(observedAt: string, value: string): NetworkChange {
  return { observedAt, kind: 'added', prefix: value, family: 4, country: 'VN' };
}

describe('summarizeNetwork', () => {
  it('counts blocks per family and distinct PoPs and places', () => {
    const summary = summarizeNetwork([
      prefix({ prefix: '150.228.161.0/24', city: 'Saigon', pop: 'sgnnvnm1' }),
      prefix({ prefix: '74.245.16.0/24', city: 'Saigon', pop: 'sgnnvnm1' }),
      prefix({ prefix: '69.195.190.172/30', city: 'Hanoi', pop: null }),
      prefix({ prefix: '2406:2d40:6c00::/38', city: 'Saigon', pop: 'sgnnvnm1' }),
    ]);
    expect(summary).toEqual({ ipv4: 3, ipv6: 1, pops: ['sgnnvnm1'], places: 2 });
  });

  it('is empty-safe', () => {
    expect(summarizeNetwork([])).toEqual({ ipv4: 0, ipv6: 0, pops: [], places: 0 });
  });
});

describe('groupByPlace', () => {
  it('puts the place with most blocks first and undeclared blocks last', () => {
    const groups = groupByPlace([
      prefix({ prefix: '2605:59c7:a000:b1d::/64' }),
      prefix({ prefix: '69.195.190.172/30', city: 'Hanoi', region: 'VN-HN' }),
      prefix({ prefix: '74.245.16.0/24', city: 'Saigon', region: 'VN-SG', pop: 'sgnnvnm1' }),
      prefix({ prefix: '9.161.186.0/25', city: 'Saigon', region: 'VN-SG' }),
      prefix({ prefix: '69.195.163.248/30', city: 'Can Tho', region: 'VN-CT' }),
    ]);
    expect(groups.map((group) => [group.place, group.pops, group.prefixes.length])).toEqual([
      ['Saigon, VN-SG', ['sgnnvnm1'], 2],
      ['Can Tho, VN-CT', [], 1],
      ['Hanoi, VN-HN', [], 1],
      [null, [], 1],
    ]);
  });
});

describe('groupByDay', () => {
  it('keeps the order and groups neighbours of the same day', () => {
    const days = groupByDay(
      [change('2026-12-08T23:05:00Z', 'a'), change('2026-12-08T22:00:00Z', 'b'), change('2026-11-25T19:20:00Z', 'c')],
      (iso) => iso.slice(0, 10),
    );
    expect(days.map((day) => [day.day, day.changes.map((item) => item.prefix)])).toEqual([
      ['2026-12-08', ['a', 'b']],
      ['2026-11-25', ['c']],
    ]);
  });
});

describe('splitRecent', () => {
  const days = [{ changes: [1, 2, 3] }, { changes: [4, 5] }, { changes: [6] }];

  it('keeps whole days until enough changes are shown', () => {
    expect(splitRecent(days, 4)).toEqual({ recent: days.slice(0, 2), older: days.slice(2) });
    expect(splitRecent(days, 3)).toEqual({ recent: days.slice(0, 1), older: days.slice(1) });
  });

  it('leaves nothing behind when there are few changes', () => {
    expect(splitRecent(days, 10)).toEqual({ recent: days, older: [] });
    expect(splitRecent([], 4)).toEqual({ recent: [], older: [] });
  });
});

describe('placeLabel', () => {
  it('joins what the feed gives', () => {
    expect(placeLabel('Saigon', 'VN-SG')).toBe('Saigon, VN-SG');
    expect(placeLabel('Quang Ha', '')).toBe('Quang Ha');
    expect(placeLabel(null, undefined)).toBeNull();
  });
});
