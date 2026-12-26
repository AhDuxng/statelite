'use client';

import { useCallback, useRef, useState } from 'react';
import { storageKeys } from '@/lib/storage';
import { useStoredValue } from '@/lib/useStoredValue';
import type { SkyPlace } from '../lib/visibleSatellites';

export const skyCities = [
  { key: 'hanoi', lat: 21.0278, lon: 105.8342 },
  { key: 'danang', lat: 16.0544, lon: 108.2022 },
  { key: 'hcmc', lat: 10.8231, lon: 106.6297 },
] as const;

export type SkyChoice = (typeof skyCities)[number]['key'] | 'me';
export type LocateStatus = 'idle' | 'pending' | 'denied' | 'failed';

const locateOptions: PositionOptions = { enableHighAccuracy: false, maximumAge: 600_000, timeout: 15_000 };

export function useSkyPlace() {
  const [storedCity, setStoredCity] = useStoredValue(storageKeys.skyCity);
  const [fix, setFix] = useState<SkyPlace | null>(null);
  const [status, setStatus] = useState<LocateStatus>('idle');
  const latestChoice = useRef(0);
  const city = skyCities.find((item) => item.key === storedCity) ?? skyCities[0];

  const choose = useCallback(
    (next: SkyChoice) => {
      latestChoice.current += 1;
      const thisChoice = latestChoice.current;
      if (next !== 'me') {
        setFix(null);
        setStatus('idle');
        setStoredCity(next);
        return;
      }
      if (!navigator.geolocation) {
        setStatus('failed');
        return;
      }
      setStatus('pending');
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (thisChoice !== latestChoice.current) return;
          setFix({ lat: position.coords.latitude, lon: position.coords.longitude });
          setStatus('idle');
        },
        (error) => {
          if (thisChoice !== latestChoice.current) return;
          setStatus(error.code === error.PERMISSION_DENIED ? 'denied' : 'failed');
        },
        locateOptions,
      );
    },
    [setStoredCity],
  );

  const choice: SkyChoice = fix ? 'me' : city.key;
  return { choice, place: fix ?? city, status, choose };
}
