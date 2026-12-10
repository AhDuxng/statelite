import { describe, expect, it } from 'vitest';
import { encodeReceived, markReceived } from '../src/udpEcho';

describe('received bitmap', () => {
  it('matches the node encoding', () => {
    let bits: Uint8Array<ArrayBuffer> = new Uint8Array(1);
    for (const seq of [1, 3, 8, 9, 17]) bits = markReceived(bits, seq);
    expect(encodeReceived(bits, 17)).toBe('hQEB');
  });

  it('grows past its initial size', () => {
    let bits: Uint8Array<ArrayBuffer> = new Uint8Array(1);
    bits = markReceived(bits, 5000);
    expect(bits.length).toBeGreaterThanOrEqual(625);
    expect(bits[624]).toBe(1 << 7);
  });
});
