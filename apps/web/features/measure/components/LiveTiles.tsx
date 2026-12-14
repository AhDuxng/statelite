import type { RefObject } from 'react';
import type { LiveMetric } from '../lib/liveStore';

export interface LiveTile {
  metric: LiveMetric;
  label: string;
  unit: string;
}

interface LiveTilesProps {
  label: string;
  tiles: LiveTile[];
  valueRefs: Record<LiveMetric, RefObject<HTMLSpanElement | null>>;
  sparkRefs: Record<LiveMetric, RefObject<SVGPathElement | null>>;
}

export const sparkWidth = 120;
export const sparkHeight = 28;

export function LiveTiles({ label, tiles, valueRefs, sparkRefs }: LiveTilesProps) {
  return (
    <dl aria-label={label} className="m-0 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      {tiles.map((tile) => (
        <div key={tile.metric} className="flex min-w-0 flex-col gap-1 rounded-xl border border-line bg-white px-3.5 py-3">
          <dt className="truncate text-[13px] text-text3">{tile.label}</dt>
          <dd className="m-0 flex items-baseline gap-1.5">
            <span ref={valueRefs[tile.metric]} className="num text-[22px] text-ink">
              —
            </span>
            <span className="text-[13px] text-text3">{tile.unit}</span>
          </dd>
          <svg aria-hidden="true" viewBox={`0 0 ${sparkWidth} ${sparkHeight}`} preserveAspectRatio="none" className="h-7 w-full overflow-visible">
            <path ref={sparkRefs[tile.metric]} fill="none" stroke="#39acb6" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      ))}
    </dl>
  );
}
