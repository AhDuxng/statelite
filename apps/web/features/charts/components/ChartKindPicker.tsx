import type { ReactNode } from 'react';
import { chartKinds, type ChartKind } from '../lib/chartState';

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const drawings: Record<ChartKind, ReactNode> = {
  hist: <path d="M5 23v-5M10 23V12M15 23V6M20 23V10M25 23v-7" {...stroke} strokeWidth="3.4" strokeLinecap="butt" />,
  cdf: <path d="M4 23h5v-5h4v-6h5V7h8" {...stroke} />,
  time: <path d="M4 19l6-6 5 4 5-9 6 4" {...stroke} />,
  hour: (
    <>
      <circle cx="15" cy="14" r="10" {...stroke} />
      <path d="M15 8v6l4 3" {...stroke} />
    </>
  ),
  box: <path d="M15 4v5M15 19v5M9 9h12v10H9zM9 14h12M12 4h6M12 24h6" {...stroke} />,
};

interface ChartKindPickerProps {
  label: string;
  value: ChartKind;
  names: Record<ChartKind, string>;
  hints: Record<ChartKind, string>;
  onChange: (kind: ChartKind) => void;
}

export function ChartKindPicker({ label, value, names, hints, onChange }: ChartKindPickerProps) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-5 gap-1.5 self-start max-lg:w-full sm:gap-2 lg:grid-cols-1">
      {chartKinds.map((kind) => {
        const on = kind === value;
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(kind)}
            className={`flex min-w-0 flex-col items-center gap-1 rounded-lg border px-1 py-2 text-center lg:flex-row lg:gap-3 lg:px-3 lg:py-2.5 lg:text-left ${
              on ? 'border-primary bg-select text-ink' : 'border-line bg-white text-text2 hover:border-primary hover:bg-panel hover:text-ink'
            }`}
          >
            <svg width="30" height="28" viewBox="0 0 30 28" aria-hidden="true" className={`shrink-0 ${on ? 'text-primary-text' : 'text-text3'}`}>
              {drawings[kind]}
            </svg>
            <span className="flex min-w-0 flex-col">
              <span className="text-[12px] font-medium leading-tight sm:text-[14px] lg:text-[15px]">{names[kind]}</span>
              <span className="text-[13px] leading-snug text-text3 max-lg:hidden">{hints[kind]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
