import type { ReactNode, RefObject } from 'react';
import type { PhaseName } from '@statelite/engine/protocol';
import { ArrowIcon } from '@/components/ui/icons';
import { outlineButton } from '@/components/ui/buttonStyles';
import { Gauge } from './Gauge';
import { PhaseBar } from './PhaseBar';

export interface RunningLabels {
  gauge: string;
  liveLabel: string;
  chart: string;
  legendThroughput: string;
  legendRtt: string;
  stop: string;
  seeResult: string;
  unit: string;
  ms: string;
  totalClock: string;
  status: string | null;
}

interface RunningPanelProps {
  labels: RunningLabels;
  phases: { name: PhaseName; label: string }[];
  current: PhaseName | null;
  done: PhaseName[];
  arcRef: RefObject<SVGPathElement | null>;
  valueRef: RefObject<HTMLSpanElement | null>;
  clockRef: RefObject<HTMLSpanElement | null>;
  chartRef: RefObject<HTMLDivElement | null>;
  tiles: ReactNode;
  canStop: boolean;
  onStop: () => void;
}

export function RunningPanel(props: RunningPanelProps) {
  const { labels } = props;
  return (
    <div className="flex flex-1 animate-fade-in flex-col gap-7">
      <PhaseBar phases={props.phases} current={props.current} done={props.done} />
      <div className="flex flex-col items-center gap-3">
        <span className="text-[18px] uppercase tracking-[0.04em] text-primary-text">{labels.liveLabel}</span>
        <div className="w-full max-w-[300px]">
          <Gauge ariaLabel={labels.gauge} width={300} arcRef={props.arcRef}>
            <div className="absolute inset-x-0 top-[44.8%] flex flex-col items-center leading-[1.05]" aria-live="off">
              <span ref={props.valueRef} className="num text-[44px] font-light">
                -
              </span>
              <span className="text-[14px] text-text2">{labels.unit}</span>
            </div>
          </Gauge>
        </div>
      </div>
      {props.tiles}
      <div ref={props.chartRef} role="img" aria-label={labels.chart} className="h-[140px] w-full" />
      <div className="flex flex-wrap gap-6 text-[13px] text-muted">
        <span className="flex items-center gap-2">
          <span className="h-[3px] w-[18px] rounded-sm bg-primary" />
          {labels.legendThroughput}
        </span>
        <span className="flex items-center gap-2">
          <span className="h-0 w-[18px] border-t-[1.5px] border-dashed border-text3" />
          {labels.legendRtt}
        </span>
        <span className="ml-auto num">
          <span ref={props.clockRef}>00:00</span> / {labels.totalClock}
        </span>
      </div>
      {labels.status ? (
        <p className="m-0 text-[15px] text-text2" role="status">
          {labels.status}
        </p>
      ) : null}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={props.onStop}
          disabled={!props.canStop}
          className={outlineButton}
        >
          {labels.stop}
        </button>
        <span className="flex h-11 items-center gap-2 rounded-lg bg-primary px-5 font-medium text-ink opacity-50" aria-disabled="true">
          {labels.seeResult}
          <ArrowIcon />
        </span>
      </div>
    </div>
  );
}
