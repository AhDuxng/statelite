import type { PhaseName } from '@statelite/engine/protocol';

interface PhaseBarProps {
  phases: { name: PhaseName; label: string }[];
  current: PhaseName | null;
  done: PhaseName[];
}

export function PhaseBar({ phases, current, done }: PhaseBarProps) {
  return (
    <ol className="m-0 grid list-none gap-1.5 p-0" style={{ gridTemplateColumns: `repeat(${phases.length}, minmax(0, 1fr))` }}>
      {phases.map((phase) => {
        const isDone = done.includes(phase.name);
        const isNow = phase.name === current;
        return (
          <li key={phase.name} className="flex flex-col gap-2" aria-current={isNow ? 'step' : undefined}>
            <span className={`block h-1 rounded-sm transition-colors duration-300 ${isDone ? 'bg-primary-text' : isNow ? 'animate-pulse bg-primary' : 'bg-[#D5DFE2]'}`} />
            <span className={`text-[13px] transition-colors duration-300 ${isNow ? 'font-medium text-ink' : isDone ? 'text-text2' : 'text-[#5E6D72]'}`}>{phase.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
