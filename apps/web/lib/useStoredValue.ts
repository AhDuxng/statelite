'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { readStorage, writeStorage } from './storage';

const changeEvent = 'sl-storage';

function subscribe(callback: () => void): () => void {
  window.addEventListener('storage', callback);
  window.addEventListener(changeEvent, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(changeEvent, callback);
  };
}

export function useStoredValue(key: string): [string | null, (value: string | null) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => readStorage(key),
    () => null,
  );
  const setValue = useCallback(
    (next: string | null) => {
      writeStorage(key, next);
      window.dispatchEvent(new Event(changeEvent));
    },
    [key],
  );
  return [value, setValue];
}
