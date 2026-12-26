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

interface SplitSide {
  line: string;
  fill?: string;
}

export interface LineSplit {
  axis: 'x' | 'y';
  at: number;
  below: SplitSide;
  above: SplitSide;
}

export interface LineChartData {
  x: number[];
  series: ChartSeries[];
  xIsTime: boolean;
  stepped?: boolean;
  yMax?: number;
  ySplits?: number[];
  split?: LineSplit;
  band?: { from: number; to: number; color: string };
  formatX: (value: number) => string;
  formatY: (value: number) => string;
  onCursor?: (index: number | null) => void;
}

// Paints the first series in one colour up to split.at and in the other beyond it.
function splitPaint(split: LineSplit, below: string, above: string) {
  return (u: uPlotType): CanvasGradient | string => {
    const { left, top, width, height } = u.bbox;
    const horizontal = split.axis === 'x';
    const [start, end] = horizontal ? [left, left + width] : [top + height, top];
    if (!Number.isFinite(start) || start === end) return below;
    const at = Math.min(1, Math.max(0, (u.valToPos(split.at, split.axis, true) - start) / (end - start)));
    const gradient = horizontal ? u.ctx.createLinearGradient(start, 0, end, 0) : u.ctx.createLinearGradient(0, start, 0, end);
    gradient.addColorStop(at, below);
    gradient.addColorStop(at, above);
    return gradient;
  };
}

function paintBand({ from, to, color }: NonNullable<LineChartData['band']>) {
  return (u: uPlotType) => {
    const top = u.valToPos(to, 'y', true);
    u.ctx.fillStyle = color;
    u.ctx.fillRect(u.bbox.left, top, u.bbox.width, u.valToPos(from, 'y', true) - top);
  };
}

export function useLineChart(data: LineChartData | null, height: number) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const key = data ? JSON.stringify([data.x, data.series.map((item) => [item.values, item.color]), data.split, data.band]) : '';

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
          cursor: { y: false, points: current.split ? { size: 8, fill: '#0B1418', stroke: '#FFFFFF' } : { size: 6 } },
          hooks: {
            ...(current.onCursor ? { setCursor: [(u: uPlotType) => current.onCursor?.(u.cursor.idx ?? null)] } : {}),
            ...(current.band ? { drawClear: [paintBand(current.band)] } : {}),
          },
          scales: { x: { time: false }, y: { range: (_u, _min, max) => [0, current.yMax ?? Math.max(1, max * 1.1)] } },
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
              splits: current.ySplits,
              values: (_u, ticks) => ticks.map((tick) => current.formatY(tick)),
              font: '12px Roboto, system-ui, sans-serif',
              size: 48,
            },
          ],
          series: [
            {},
            ...current.series.map((item, index) => ({
              label: item.label,
              stroke: current.split && index === 0 ? splitPaint(current.split, current.split.below.line, current.split.above.line) : item.color,
              fill: current.split?.below.fill && current.split.above.fill && index === 0 ? splitPaint(current.split, current.split.below.fill, current.split.above.fill) : undefined,
              width: item.width ?? 2,
              dash: item.dash,
              spanGaps: false,
              paths: current.stepped ? UPlot.paths.stepped?.({ align: 1 }) : undefined,
              points: { show: !current.stepped && !item.dash && current.x.length < 40 },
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
