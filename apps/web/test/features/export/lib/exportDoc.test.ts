import { describe, expect, it } from 'vitest';
import { toCsv } from '@/features/export/lib/exportDoc';

describe('toCsv', () => {
  it('adds a BOM, uses CRLF and quotes cells that need it', () => {
    const csv = toCsv(['key', 'value'], [
      ['a,b', 1.5],
      ['say "hi"', null],
    ]);
    expect(csv).toBe('﻿key,value\r\n"a,b",1.5\r\n"say ""hi""",\r\n');
  });

  it('neutralises cells that a spreadsheet would run as formulas', () => {
    expect(toCsv(['x'], [['=HYPERLINK("x")'], ['-1+2'], ['@SUM(A1)']])).toBe('﻿x\r\n"\'=HYPERLINK(""x"")"\r\n\'-1+2\r\n\'@SUM(A1)\r\n');
  });

  it('drops float32 noise past seven significant digits', () => {
    expect(toCsv(['x'], [[469.08355712890625], [0.5810158252716064], [12345678]])).toBe('\ufeffx\r\n469.0836\r\n0.5810158\r\n12345678\r\n');
  });

  it('writes negative numbers as numbers', () => {
    expect(toCsv(['x'], [[-3], [Number.NaN]])).toBe('﻿x\r\n-3\r\n\r\n');
  });
});
