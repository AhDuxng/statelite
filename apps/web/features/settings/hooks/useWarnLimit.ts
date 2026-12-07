'use client';

import { storageKeys } from '@/lib/storage';
import { useStoredValue } from '@/lib/useStoredValue';

export const defaultWarnLimitGb = 5;

export function useWarnLimit(): { limitGb: number | null; setEnabled: (enabled: boolean) => void } {
  const [stored, setStored] = useStoredValue(storageKeys.warnLimitGb);
  const parsed = stored === null ? null : Number(stored);
  return {
    limitGb: parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
    setEnabled: (enabled) => setStored(enabled ? String(defaultWarnLimitGb) : null),
  };
}
