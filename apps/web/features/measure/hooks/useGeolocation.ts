'use client';

import { useCallback, useRef, useState } from 'react';

export interface GeoFix {
  lat: number;
  lon: number;
  accuracyM: number;
}

export type GeoStatus = 'idle' | 'pending' | 'ok' | 'denied' | 'error';

export const maxAccuracyM = 200;

export function useGeolocation() {
  const [status, setStatus] = useState<GeoStatus>('idle');
  const [fix, setFix] = useState<GeoFix | null>(null);
  const pending = useRef<Promise<GeoFix | null> | null>(null);

  const request = useCallback((): Promise<GeoFix | null> => {
    if (pending.current) return pending.current;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('error');
      return Promise.resolve(null);
    }
    setStatus('pending');
    pending.current = new Promise<GeoFix | null>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const next = { lat: position.coords.latitude, lon: position.coords.longitude, accuracyM: position.coords.accuracy };
          setFix(next);
          setStatus('ok');
          pending.current = null;
          resolve(next);
        },
        (error) => {
          setStatus(error.code === error.PERMISSION_DENIED ? 'denied' : 'error');
          pending.current = null;
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
      );
    });
    return pending.current;
  }, []);

  return { status, fix, request };
}
