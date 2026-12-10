export interface LastResult {
  sessionId: string;
  shareId: string;
}

const lastResultKey = 'sl.lastResult';
const changeEvent = 'sl:lastResult';

export function parseLastResult(raw: string | null): LastResult | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<LastResult> | null;
    if (typeof value?.sessionId !== 'string' || typeof value.shareId !== 'string') return null;
    return { sessionId: value.sessionId, shareId: value.shareId };
  } catch {
    return null;
  }
}

export function readLastResultRaw(): string | null {
  try {
    return window.sessionStorage.getItem(lastResultKey);
  } catch {
    return null;
  }
}

export function writeLastResult(value: LastResult | null): void {
  try {
    if (value) window.sessionStorage.setItem(lastResultKey, JSON.stringify(value));
    else window.sessionStorage.removeItem(lastResultKey);
  } catch {
    return;
  } finally {
    window.dispatchEvent(new Event(changeEvent));
  }
}

export function forgetLastResult(sessionId?: string): void {
  const current = parseLastResult(readLastResultRaw());
  if (current && (sessionId === undefined || current.sessionId === sessionId)) writeLastResult(null);
}

export function subscribeLastResult(listener: () => void): () => void {
  window.addEventListener(changeEvent, listener);
  return () => window.removeEventListener(changeEvent, listener);
}
