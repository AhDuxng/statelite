import { describe, expect, it } from 'vitest';
import { parseMeasureParams } from '@/lib/urlParams';
import { buildCsp, nodeOriginList } from '@/lib/csp';
import { colorFor } from '@/lib/mapScale';

describe('url params', () => {
  it('accepts valid values and ignores unknown ones', () => {
    expect(parseMeasureParams(new URLSearchParams('run=1&test=upload&node=hn1'))).toEqual({
      run: true,
      test: 'upload',
      node: 'hn1',
      debug: false,
    });
    expect(parseMeasureParams(new URLSearchParams('test=ping&node=../x'))).toEqual({
      run: false,
      test: null,
      node: null,
      debug: false,
    });
  });
});

describe('csp', () => {
  it('adds https and wss node origins to connect-src', () => {
    const origins = nodeOriginList('https://n.example:8443/, junk');
    expect(origins).toEqual(['https://n.example:8443']);
    const csp = buildCsp(origins, false);
    expect(csp).toContain("connect-src 'self' https://n.example:8443 wss://n.example:8443");
    expect(csp).not.toContain('unsafe-eval');
  });
});

describe('map scale', () => {
  it('uses darker colors for better values', () => {
    expect(colorFor('dl', 10)).toBe('#CFEDEF');
    expect(colorFor('dl', 250)).toBe('#0E4F55');
    expect(colorFor('rtt', 30)).toBe('#0E4F55');
    expect(colorFor('rtt', 150)).toBe('#CFEDEF');
    expect(colorFor('ul', null)).toBe('#D5DFE2');
  });
});
