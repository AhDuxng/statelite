import { describe, expect, it } from 'vitest';
import { resourceSpanMs } from '../src/browse';
import { nextFrameSize, randomBytes } from '../src/dataStreams';
import { quantileR7 } from '../src/loopDelay';
import { parseNodeMessage, phasesForMode } from '../src/protocol';
import { highestHeldLevel, levelName } from '../src/stream';

describe('protocol', () => {
  it('parses known messages and rejects others', () => {
    expect(parseNodeMessage('{"type":"probe","seq":3,"t":10}')).toEqual({ type: 'probe', seq: 3, t: 10 });
    expect(parseNodeMessage('{"type":"unknown"}')).toBeNull();
    expect(parseNodeMessage('not json')).toBeNull();
    expect(parseNodeMessage('null')).toBeNull();
  });

  it('maps modes to phases', () => {
    expect(phasesForMode('speed')).toEqual(['idle', 'download', 'upload']);
    expect(phasesForMode('latency')).toEqual(['idle']);
  });
});

describe('frames', () => {
  it('doubles the frame after 16x of the current size, capped', () => {
    expect(nextFrameSize(8192, 8192 * 16, 1048576)).toBe(8192);
    expect(nextFrameSize(8192, 8192 * 16 + 1, 1048576)).toBe(16384);
    expect(nextFrameSize(1048576, 1e12, 1048576)).toBe(1048576);
  });

  it('fills random bytes beyond the getRandomValues limit', () => {
    const bytes = randomBytes(200000);
    expect(bytes.byteLength).toBe(200000);
    expect(bytes.subarray(150000).some((b) => b !== 0)).toBe(true);
  });
});

describe('quantileR7', () => {
  it('matches numpy.percentile defaults', () => {
    expect(quantileR7([1, 2, 3, 4], 0.95)).toBeCloseTo(3.85, 10);
    expect(quantileR7([10], 0.5)).toBe(10);
    expect(quantileR7([], 0.5)).toBeNull();
  });
});

describe('resourceSpanMs', () => {
  it('spans from the first start to the last responseEnd of one run', () => {
    const entries = [
      { name: 'https://n/obj/a?r=1-x', startTime: 100, responseEnd: 180, duration: 80 },
      { name: 'https://n/obj/b?r=1-x', startTime: 110, responseEnd: 260, duration: 150 },
      { name: 'https://n/obj/b?r=2-y', startTime: 300, responseEnd: 900, duration: 600 },
    ] as unknown as PerformanceEntry[];
    expect(resourceSpanMs(entries, 'r=1-x')).toBe(160);
    expect(resourceSpanMs(entries, 'r=9')).toBeNull();
  });
});

describe('stream levels', () => {
  it('keeps the highest level held at least 4 s', () => {
    expect(
      highestHeldLevel([
        { height: 720, startMs: 0, endMs: 5000 },
        { height: 2160, startMs: 5000, endMs: 7000 },
        { height: 1080, startMs: 7000, endMs: 12000 },
      ]),
    ).toBe(1080);
    expect(highestHeldLevel([])).toBeNull();
    expect(levelName(2160)).toBe('2160p');
  });
});
