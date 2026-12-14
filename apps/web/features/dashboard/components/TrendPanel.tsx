import type { ReactNode, RefObject } from 'react';
import { LineChart } from '@/components/charts/LineChart';

interface TrendPanelProps {
  title: string;
  metricPicker: ReactNode;
  chartRef: RefObject<HTMLDivElement | null>;
  chartLabel: string;
  height: number;
  legend: { label: string; color: string; dashed?: boolean }[];
  emptyText: string | null;
  readoutRef: RefObject<HTMLParagraphElement | null>;
  readoutHint: string;
}

export function TrendPanel({ title, metricPicker, chartRef, chartLabel, height, legend, emptyText, readoutRef, readoutHint }: TrendPanelProps) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="m-0 text-[22px] font-medium text-deep">{title}</h2>
        {metricPicker}
      </div>
      <LineChart chartRef={chartRef} ariaLabel={chartLabel} height={height} legend={legend} emptyText={emptyText} />
      {emptyText ? null : (
        <p ref={readoutRef} className="num m-0 min-h-[24px] text-[14px] text-text2" aria-live="off">
          {readoutHint}
        </p>
      )}
    </section>
  );
}
