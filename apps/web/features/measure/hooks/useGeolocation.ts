'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface GeoFix {
  lat: number;
  lon: number;
  accuracyM: number;
}

export type GeoStatus = 'idle' | 'pending' | 'ok' | 'denied' | 'error';

export function useGeolocation() {
  const [status, setStatus] = useState<GeoStatus>('idle');
  const [fix, setFix] = useState<GeoFix | null>(null);
  const bestRef = useRef<GeoFix | null>(null);
  const watchRef = useRef<number | null>(null);

  const stop = useCallback((): GeoFix | null => {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
    return bestRef.current;
  }, []);

  const start = useCallback((): Promise<GeoStatus> => {
    stop();
    bestRef.current = null;
    setFix(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('error');
      return Promise.resolve('error');
    }
    setStatus('pending');
    return new Promise<GeoStatus>((resolve) => {
      let settled = false;
      const settle = (next: GeoStatus) => {
        setStatus(next);
        if (settled) return;
        settled = true;
        resolve(next);
      };
      watchRef.current = navigator.geolocation.watchPosition(
        (position) => {
          const next = { lat: position.coords.latitude, lon: position.coords.longitude, accuracyM: position.coords.accuracy };
          if (!bestRef.current || next.accuracyM < bestRef.current.accuracyM) {
            bestRef.current = next;
            setFix(next);
          }
          settle('ok');
        },
        (error) => {
          if (error.code === error.PERMISSION_DENIED) {
            stop();
            settle('denied');
          } else if (!bestRef.current) {
            settle('error');
          }
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
      );
    });
  }, [stop]);

  useEffect(
    () => () => {
      stop();
    },
    [stop],
  );

  const best = useCallback(() => bestRef.current, []);

  return { status, fix, start, stop, best };
}
