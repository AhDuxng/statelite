'use client';

import { useEffect, useRef } from 'react';
import { arcPath, gaugeStartDeg, valueToAngle } from '@/lib/gauge';
import { convertSpeed, formatClock, formatMs, formatNumber, speedDigits, type SpeedUnit } from '@/lib/format';
import type { LiveStore } from '../lib/liveStore';

export function useLiveGauge(store: LiveStore, unit: SpeedUnit, locale: string) {
  const arcRef = useRef<SVGPathElement>(null);
  const valueRef = useRef<HTMLSpanElement>(null);
  const idleRef = useRef<HTMLSpanElement>(null);
  const loadedRef = useRef<HTMLSpanElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    function render() {
      const latest = store.latest;
      const mbps = latest.mbps ?? 0;
      if (arcRef.current) arcRef.current.setAttribute('d', arcPath(gaugeStartDeg, valueToAngle(mbps)));
      if (valueRef.current) {
        const value = convertSpeed(mbps, unit);
        valueRef.current.textContent = latest.mbps === null ? '—' : formatNumber(value, locale, speedDigits(value));
      }
      if (idleRef.current) idleRef.current.textContent = formatMs(latest.rttIdleMs, locale);
      if (loadedRef.current) loadedRef.current.textContent = formatMs(latest.rttLoadedMs, locale);
      if (clockRef.current) clockRef.current.textContent = formatClock(latest.elapsedS);
    }
    render();
    return store.subscribe(render);
  }, [store, unit, locale]);

  return { arcRef, valueRef, idleRef, loadedRef, clockRef };
}
