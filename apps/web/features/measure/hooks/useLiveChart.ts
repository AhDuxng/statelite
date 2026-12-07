'use client';

import { useEffect, useRef } from 'react';
import type uPlotType from 'uplot';
import type { LiveStore } from '../lib/liveStore';

export function useLiveChart(store: LiveStore, active: boolean) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!active || !container) return;
    let chart: uPlotType | null = null;
    let cancelled = false;
    let unsubscribe: () => void = () => undefined;

    void Promise.all([import('uplot'), import('uplot/dist/uPlot.min.css')]).then(([module]) => {
      if (cancelled) return;
      const UPlot = module.default;
      chart = new UPlot(
        {
          width: container.clientWidth,
          height: 140,
          legend: { show: false },
          cursor: { show: false },
          scales: { x: { time: false }, mbps: { range: (_u, _min, max) => [0, Math.max(10, max * 1.1)] }, rtt: { range: (_u, _min, max) => [0, Math.max(50, max * 1.2)] } },
          axes: [{ show: false }, { show: false, scale: 'mbps' }, { show: false, scale: 'rtt', side: 1 }],
          series: [
            {},
            { scale: 'mbps', stroke: '#39ACB6', width: 2.5, spanGaps: false },
            { scale: 'rtt', stroke: '#56666C', width: 1.2, dash: [3, 4], spanGaps: true },
          ],
        },
        [store.times, store.throughput, store.rtt] as unknown as uPlotType.AlignedData,
        container,
      );
      const update = () => chart?.setData([store.times, store.throughput, store.rtt] as unknown as uPlotType.AlignedData);
      unsubscribe = store.subscribe(update);
    });

    const resize = () => chart?.setSize({ width: container.clientWidth, height: 140 });
    window.addEventListener('resize', resize);
    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener('resize', resize);
      chart?.destroy();
    };
  }, [store, active]);

  return containerRef;
}
