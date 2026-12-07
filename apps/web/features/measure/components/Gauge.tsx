import type { ReactNode, RefObject } from 'react';
import { arcPath, gaugeEndDeg, gaugeLabelPositions, gaugeStartDeg, gaugeTicks } from '@/lib/gauge';

const ticks = gaugeTicks();
const labels = gaugeLabelPositions();
const trackPath = arcPath(gaugeStartDeg, gaugeEndDeg);

interface GaugeProps {
  ariaLabel: string;
  width: number;
  arcRef?: RefObject<SVGPathElement | null>;
  children?: ReactNode;
}

export function Gauge({ ariaLabel, width, arcRef, children }: GaugeProps) {
  return (
    <div className="relative w-full" style={{ maxWidth: width, aspectRatio: '360 / 300' }}>
      <svg viewBox="0 0 360 300" role="img" aria-label={ariaLabel} className="block h-full w-full">
        <path d={trackPath} fill="none" stroke="#E3EAEC" strokeWidth="14" strokeLinecap="round" />
        {arcRef ? (
          <path ref={arcRef} d={arcPath(gaugeStartDeg, gaugeStartDeg)} fill="none" stroke="#39ACB6" strokeWidth="14" strokeLinecap="round" />
        ) : null}
        {ticks.map((tick) => (
          <line
            key={`${tick.x1.toFixed(1)}-${tick.y1.toFixed(1)}`}
            x1={tick.x1}
            y1={tick.y1}
            x2={tick.x2}
            y2={tick.y2}
            stroke={tick.major ? '#9FB3B8' : '#C9D3D6'}
            strokeWidth={tick.major ? 1.6 : 1}
          />
        ))}
        {labels.map((label) => (
          <text key={label.value} x={label.x} y={label.y} textAnchor="middle" fontSize="12" fill="#3E4E54" fontFamily="Roboto, sans-serif">
            {label.value}
          </text>
        ))}
      </svg>
      {children}
    </div>
  );
}
