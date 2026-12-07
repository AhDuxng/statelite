import type { TestMode } from '@statelite/engine/protocol';

export type ChooserMode = 'full' | 'speed' | 'browse' | 'stream';

export const chooserModes: ChooserMode[] = ['full', 'speed', 'browse', 'stream'];

export const consentVersion = '2026-12-05';

const estimatedSeconds: Record<TestMode, number> = {
  full: 63,
  speed: 37,
  download: 16,
  upload: 16,
  latency: 6,
  browse: 15,
  stream: 25,
};

export function estimateSeconds(mode: TestMode): number {
  return estimatedSeconds[mode];
}

export function effectiveMode(chooser: ChooserMode, urlTest: 'download' | 'upload' | 'latency' | null): TestMode {
  return urlTest ?? chooser;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  const low = sorted[Math.floor(middle)] ?? 0;
  const high = sorted[Math.ceil(middle)] ?? low;
  return (low + high) / 2;
}
