import type { ReactNode, RefObject } from 'react';
import { quietButton } from '@/components/ui/buttonStyles';

export interface LiveMonitorRefs {
  valueRef: RefObject<HTMLSpanElement | null>;
  sparkRef: RefObject<SVGPathElement | null>;
  minRef: RefObject<HTMLElement | null>;
  medianRef: RefObject<HTMLElement | null>;
  lossRef: RefObject<HTMLElement | null>;
  countRef: RefObject<HTMLElement | null>;
}

interface LiveMonitorProps {
  labels: {
    title: string;
    subtitle: string;
    toggle: string;
    unit: string;
    min: string;
    median: string;
    loss: string;
    count: string;
    chart: string;
    note: string;
    status: string | null;
  };
  refs: LiveMonitorRefs;
  running: boolean;
  available: boolean;
  emptyText: string;
  sparkWidth: number;
  sparkHeight: number;
  serverPicker: ReactNode;
  onToggle: () => void;
}

export function LiveMonitor({ labels, refs, running, available, emptyText, sparkWidth, sparkHeight, serverPicker, onToggle }: LiveMonitorProps) {
  const stats = [
    { label: labels.min, ref: refs.minRef },
    { label: labels.median, ref: refs.medianRef },
    { label: labels.loss, ref: refs.lossRef },
    { label: labels.count, ref: refs.countRef },
  ];
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-white p-5 shadow-[0_12px_32px_-24px_rgba(21,94,101,0.45)] md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="m-0 flex items-center gap-2 text-[20px] font-medium text-deep">
            <span className={`h-2.5 w-2.5 rounded-full ${running ? 'bg-primary' : 'bg-line-strong'}`} aria-hidden="true" />
            {labels.title}
          </h2>
          <p className="m-0 text-[14px] text-text3">{labels.subtitle}</p>
        </div>
        {available ? (
          <button type="button" onClick={onToggle} className={`${quietButton} h-9 px-3.5 text-[14px]`} aria-pressed={!running}>
            {labels.toggle}
          </button>
        ) : null}
      </div>
      {serverPicker}
      {available ? (
        <>
          <div className="flex items-baseline gap-2" aria-live="off">
            <span ref={refs.valueRef} className="num text-[64px] font-light leading-none text-primary-text">
              —
            </span>
            <span className="text-[16px] text-text3">{labels.unit}</span>
          </div>
          <svg
            role="img"
            aria-label={labels.chart}
            viewBox={`0 0 ${sparkWidth} ${sparkHeight}`}
            preserveAspectRatio="none"
            className="h-16 w-full overflow-visible rounded-md bg-panel"
          >
            <path ref={refs.sparkRef} fill="none" stroke="#39ACB6" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 sm:grid-cols-4">
            {stats.map((stat) => (
              <div key={stat.label} className="flex flex-col gap-0.5">
                <dt className="text-[13px] text-text3">{stat.label}</dt>
                <dd ref={stat.ref} className="num m-0 text-[18px] text-ink">
                  —
                </dd>
              </div>
            ))}
          </dl>
          {labels.status ? (
            <p className="m-0 text-[14px] text-text2" role="status">
              {labels.status}
            </p>
          ) : null}
          <p className="m-0 text-[13px] text-muted">{labels.note}</p>
        </>
      ) : (
        <p className="m-0 rounded-lg bg-panel p-4 text-[14px] text-muted">{emptyText}</p>
      )}
    </section>
  );
}
