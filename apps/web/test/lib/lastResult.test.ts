import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetLastResult, parseLastResult, readLastResultRaw, subscribeLastResult, writeLastResult } from '@/lib/lastResult';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

describe('parseLastResult', () => {
  it('rejects empty, malformed and incomplete values', () => {
    expect(parseLastResult(null)).toBeNull();
    expect(parseLastResult('{')).toBeNull();
    expect(parseLastResult('null')).toBeNull();
    expect(parseLastResult('{"shareId":"abc"}')).toBeNull();
  });

  it('keeps only the session and share ids', () => {
    expect(parseLastResult('{"sessionId":"s1","shareId":"abc","extra":1}')).toEqual({ sessionId: 's1', shareId: 'abc' });
  });
});

describe('last result storage', () => {
  beforeEach(() => vi.stubGlobal('window', Object.assign(new EventTarget(), { sessionStorage: memoryStorage() })));
  afterEach(() => vi.unstubAllGlobals());

  it('notifies subscribers when the result changes', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeLastResult(listener);
    writeLastResult({ sessionId: 's1', shareId: 'abc' });
    expect(parseLastResult(readLastResultRaw())).toEqual({ sessionId: 's1', shareId: 'abc' });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    writeLastResult(null);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('forgets only the deleted session unless told to forget any', () => {
    writeLastResult({ sessionId: 's1', shareId: 'abc' });
    forgetLastResult('s2');
    expect(readLastResultRaw()).not.toBeNull();
    forgetLastResult('s1');
    expect(readLastResultRaw()).toBeNull();
    writeLastResult({ sessionId: 's3', shareId: 'def' });
    forgetLastResult();
    expect(readLastResultRaw()).toBeNull();
  });
});
