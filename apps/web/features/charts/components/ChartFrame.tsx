import type { ReactNode, RefObject } from 'react';
import { ToneLegend, type LegendItem } from './ToneLegend';

interface ChartFrameProps {
  yLabel: string;
  xLabel: string;
  legend: LegendItem[];
  readoutRef: RefObject<HTMLParagraphElement | null>;
  readoutHint: string;
  note?: string;
  children: ReactNode;
}

export function ChartFrame({ yLabel, xLabel, legend, readoutRef, readoutHint, note, children }: ChartFrameProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className="m-0 text-[13px] text-text3">{yLabel}</p>
        <ToneLegend items={legend} />
      </div>
      {children}
      {xLabel ? <p className="m-0 text-right text-[13px] text-text3">{xLabel}</p> : null}
      <p ref={readoutRef} className="num m-0 min-h-[24px] text-[15px] text-text2">
        {readoutHint}
      </p>
      {note ? <p className="m-0 text-[14px] text-text3">{note}</p> : null}
    </div>
  );
}
