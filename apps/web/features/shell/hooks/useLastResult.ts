'use client';

import { useSyncExternalStore } from 'react';
import { parseLastResult, readLastResultRaw, subscribeLastResult, type LastResult } from '@/lib/lastResult';

export function useLastResult(): LastResult | null {
  return parseLastResult(useSyncExternalStore(subscribeLastResult, readLastResultRaw, () => null));
}
