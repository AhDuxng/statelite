import type { RefObject } from 'react';
import type { PhaseName } from '@statelite/engine/protocol';
import { outlineButton } from '@/components/ui/buttonStyles';
import { PhaseBar } from '@/features/measure/components/PhaseBar';

interface SeriesProgressProps {
  phaseLabel: string;
  unit: string;
  valueRef: RefObject<HTMLSpanElement | null>;
  phases: { name: PhaseName; label: string }[];
  current: PhaseName | null;
  done: PhaseName[];
  note: string;
  stopLabel: string;
  onStop: () => void;
}

export function SeriesProgress(props: SeriesProgressProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col">
          <span className="text-[14px] text-primary-text">{props.phaseLabel}</span>
          <span className="flex items-baseline gap-2">
            <span ref={props.valueRef} className="num text-[36px] font-light leading-none">
              -
            </span>
            <span className="text-[14px] text-text2">{props.unit}</span>
          </span>
        </div>
        <button type="button" onClick={props.onStop} className={outlineButton}>
          {props.stopLabel}
        </button>
      </div>
      <PhaseBar phases={props.phases} current={props.current} done={props.done} />
      <p className="m-0 text-[14px] text-text2">{props.note}</p>
    </div>
  );
}
