'use client';

import { useEffect, useRef } from 'react';
import type uPlotType from 'uplot';

export interface ChartSeries {
  values: (number | null)[];
  color: string;
  label: string;
  dash?: number[];
  width?: number;
}

export interface LineChartData {
  x: number[];
  series: ChartSeries[];
  xIsTime: boolean;
  formatX: (value: number) => string;
  formatY: (value: number) => string;
  onCursor?: (index: number | null) => void;
}

export function useLineChart(data: LineChartData | null, height: number) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const key = data ? JSON.stringify([data.x, data.series.map((item) => [item.values, item.color])]) : '';

  useEffect(() => {
    const container = containerRef.current;
    const current = dataRef.current;
    if (!container || !current || current.x.length === 0) return;
    let chart: uPlotType | null = null;
    let cancelled = false;
    void Promise.all([import('uplot'), import('uplot/dist/uPlot.min.css')]).then(([module]) => {
      if (cancelled) return;
      const UPlot = module.default;
      chart = new UPlot(
        {
          width: container.clientWidth,
          height,
          legend: { show: false },
          cursor: { y: false, points: { size: 6 } },
          hooks: current.onCursor ? { setCursor: [(u) => current.onCursor?.(u.cursor.idx ?? null)] } : {},
          scales: { x: { time: false }, y: { range: (_u, _min, max) => [0, Math.max(1, max * 1.1)] } },
          axes: [
            {
              stroke: '#56666C',
              grid: { show: false },
              ticks: { stroke: '#E3EAEC' },
              values: (_u, ticks) => ticks.map((tick) => current.formatX(tick)).map((label, index, all) => (index > 0 && label === all[index - 1] ? '' : label)),
              font: '12px Roboto, system-ui, sans-serif',
            },
            {
              stroke: '#56666C',
              grid: { stroke: '#EEF2F3' },
              ticks: { show: false },
              values: (_u, ticks) => ticks.map((tick) => current.formatY(tick)),
              font: '12px Roboto, system-ui, sans-serif',
              size: 48,
            },
          ],
          series: [
            {},
            ...current.series.map((item) => ({
              label: item.label,
              stroke: item.color,
              width: item.width ?? 2,
              dash: item.dash,
              spanGaps: false,
              points: { show: current.x.length < 40 },
            })),
          ],
        },
        [current.x, ...current.series.map((item) => item.values)] as unknown as uPlotType.AlignedData,
        container,
      );
    });
    const resize = () => chart?.setSize({ width: container.clientWidth, height });
    window.addEventListener('resize', resize);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', resize);
      chart?.destroy();
    };
  }, [key, height]);

  return containerRef;
}
