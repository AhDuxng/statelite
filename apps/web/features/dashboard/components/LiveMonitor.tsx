import type { ReactNode, RefObject } from 'react';
import { quietButton } from '@/components/ui/buttonStyles';
import { Disclosure } from '@/components/ui/Disclosure';

export interface LiveMonitorRefs {
  valueRef: RefObject<HTMLSpanElement | null>;
  sparkRef: RefObject<SVGPathElement | null>;
  minRef: RefObject<HTMLElement | null>;
  medianRef: RefObject<HTMLElement | null>;
  lossRef: RefObject<HTMLElement | null>;
  countRef: RefObject<HTMLElement | null>;
  outagesRef: RefObject<HTMLElement | null>;
  longestRef: RefObject<HTMLElement | null>;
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
    outages: string;
    longest: string;
    chart: string;
    noteLabel: string;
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
    { label: labels.outages, ref: refs.outagesRef },
    { label: labels.longest, ref: refs.longestRef },
  ];
  if (!available) {
    return (
      <p className="m-0 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl bg-panel px-5 py-3.5 text-[14px] text-text2">
        <span className="font-medium text-deep">{labels.title}</span>
        {emptyText}
      </p>
    );
  }
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-white p-5 shadow-[0_12px_32px_-24px_rgba(21,94,101,0.45)] md:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="m-0 flex items-center gap-2 text-[20px] font-medium text-deep">
            <span className={`h-2.5 w-2.5 rounded-full ${running ? 'bg-primary' : 'bg-line-strong'}`} aria-hidden="true" />
            {labels.title}
          </h2>
          <p className="m-0 text-[14px] text-text3">{labels.subtitle}</p>
        </div>
        <button type="button" onClick={onToggle} className={`${quietButton} h-9 shrink-0 px-3.5 text-[14px]`} aria-pressed={!running}>
          {labels.toggle}
        </button>
      </div>
      {serverPicker}
      <div className="grid items-center gap-x-8 gap-y-4 lg:grid-cols-[180px_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex items-baseline gap-2" aria-live="off">
          <span ref={refs.valueRef} className="num text-[64px] font-light leading-none text-primary-text">
            -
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
        <dl className="m-0 grid grid-cols-3 gap-x-4 gap-y-3 border-t border-line pt-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          {stats.map((stat) => (
            <div key={stat.label} className="flex flex-col gap-0.5">
              <dt className="text-[13px] text-text3">{stat.label}</dt>
              <dd ref={stat.ref} className="num m-0 text-[18px] text-ink">
                -
              </dd>
            </div>
          ))}
        </dl>
      </div>
      {labels.status ? (
        <p className="m-0 text-[14px] text-text2" role="status">
          {labels.status}
        </p>
      ) : null}
      <Disclosure label={labels.noteLabel}>
        <p className="m-0">{labels.note}</p>
      </Disclosure>
    </section>
  );
}
