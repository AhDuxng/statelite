import type { RefObject } from 'react';

interface LineChartProps {
  chartRef: RefObject<HTMLDivElement | null>;
  ariaLabel: string;
  height: number;
  legend: { label: string; color: string; dashed?: boolean }[];
  emptyText?: string | null;
}

export function LineChart({ chartRef, ariaLabel, height, legend, emptyText }: LineChartProps) {
  return (
    <div className="flex flex-col gap-3">
      {emptyText ? (
        <p className="m-0 flex items-center justify-center rounded-lg bg-panel text-[14px] text-muted" style={{ height }}>
          {emptyText}
        </p>
      ) : (
        <div ref={chartRef} role="img" aria-label={ariaLabel} className="w-full" style={{ minHeight: height }} />
      )}
      {legend.length > 0 ? (
        <div className="flex flex-wrap gap-5 text-[13px] text-muted">
          {legend.map((item) => (
            <span key={item.label} className="flex items-center gap-2">
              <span
                className="w-[18px]"
                style={item.dashed ? { borderTop: `1.5px dashed ${item.color}` } : { height: 3, borderRadius: 2, background: item.color }}
              />
              {item.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
