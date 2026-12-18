'use client';

import { createRef, useEffect, useState, type RefObject } from 'react';
import { convertSpeed, formatMs, formatNumber, speedDigits, type SpeedUnit } from '@/lib/format';
import { liveMetrics, sparkPath, type LiveMetric, type LiveStore } from '../lib/liveStore';
import { sparkHeight, sparkWidth } from '../components/LiveTiles';

function refsFor<T>(): Record<LiveMetric, RefObject<T | null>> {
  return Object.fromEntries(liveMetrics.map((metric) => [metric, createRef<T>()])) as Record<LiveMetric, RefObject<T | null>>;
}

export function useLiveTiles(store: LiveStore, unit: SpeedUnit, locale: string) {
  const [valueRefs] = useState(() => refsFor<HTMLSpanElement>());
  const [sparkRefs] = useState(() => refsFor<SVGPathElement>());

  useEffect(() => {
    function format(metric: LiveMetric, value: number | null): string {
      if (value === null) return '-';
      if (metric === 'dl' || metric === 'ul') {
        const speed = convertSpeed(value, unit);
        return formatNumber(speed, locale, speedDigits(speed));
      }
      if (metric === 'loss') return formatNumber(value, locale, 1);
      return formatMs(value, locale);
    }
    function render() {
      for (const metric of liveMetrics) {
        const valueEl = valueRefs[metric].current;
        if (valueEl) valueEl.textContent = format(metric, store.latest.values[metric]);
        const sparkEl = sparkRefs[metric].current;
        if (sparkEl) sparkEl.setAttribute('d', sparkPath(store.sparks[metric], sparkWidth, sparkHeight));
      }
    }
    render();
    return store.subscribe(render);
  }, [store, unit, locale, valueRefs, sparkRefs]);

  return { valueRefs, sparkRefs };
}
