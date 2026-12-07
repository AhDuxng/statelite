import { afterEach, describe, expect, it, vi } from 'vitest';
import { settleWithin } from '@/features/measure/lib/settle';

describe('settleWithin', () => {
  afterEach(() => vi.useRealTimers());

  it('returns the value when the promise settles in time', async () => {
    await expect(settleWithin(Promise.resolve(false), 1000, true)).resolves.toBe(false);
  });

  it('falls back when the promise never settles, like an ignored location prompt', async () => {
    vi.useFakeTimers();
    const result = settleWithin(new Promise<boolean>(() => undefined), 2000, true);
    await vi.advanceTimersByTimeAsync(2000);
    await expect(result).resolves.toBe(true);
  });
});
