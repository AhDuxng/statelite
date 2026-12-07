'use client';

import type { SpeedUnit } from '@/lib/format';
import { storageKeys } from '@/lib/storage';
import { useStoredValue } from '@/lib/useStoredValue';

export function useSpeedUnit(): { unit: SpeedUnit; setUnit: (unit: SpeedUnit) => void } {
  const [stored, setStored] = useStoredValue(storageKeys.speedUnit);
  return { unit: stored === 'mbyte' ? 'mbyte' : 'mbit', setUnit: (unit) => setStored(unit) };
}
