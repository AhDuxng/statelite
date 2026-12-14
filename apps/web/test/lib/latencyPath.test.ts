import { describe, expect, it } from 'vitest';
import { latencyShares, popCity } from '@/lib/latencyPath';

describe('latencyShares', () => {
  it('splits by each segment', () => {
    expect(latencyShares(25, 75)).toEqual([0.25, 0.75]);
    expect(latencyShares(0, 0)).toEqual([0.5, 0.5]);
  });
});

describe('popCity', () => {
  it('reads the city prefix of a PoP code', () => {
    expect(popCity('sgnnvnm1')).toBe('sgn');
    expect(popCity('SGNNVNM1')).toBe('sgn');
    expect(popCity('tkyojpn1')).toBeNull();
    expect(popCity(null)).toBeNull();
  });
});
