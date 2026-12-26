import { onMouseLeave } from './pointer';

export interface AxisTick {
  at: number;
  label: string;
}

interface BarChartProps {
  ariaLabel: string;
  height: number;
  bars: { key: string; height: number | null; fill: string }[];
  yTicks: AxisTick[];
  xTicks: AxisTick[];
  marker?: AxisTick | null;
  onActive: (index: number | null) => void;
}

export function BarChart({ ariaLabel, height, bars, yTicks, xTicks, marker, onActive }: BarChartProps) {
  return (
    <div role="img" aria-label={ariaLabel} className="num relative ml-11 mt-6 text-[12px] text-text3" style={{ height: height + 24 }}>
      <div className="absolute inset-x-0 top-0" style={{ height }}>
        {yTicks.map((tick) => (
          <div key={tick.at} className="absolute inset-x-0 border-t border-line-soft" style={{ bottom: `${tick.at * 100}%` }}>
            <span className="absolute right-full mr-2 -translate-y-1/2 whitespace-nowrap">{tick.label}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex items-stretch gap-[2px]" onPointerLeave={onMouseLeave(() => onActive(null))}>
          {bars.map((bar, index) => (
            <div key={bar.key} className="group flex min-w-0 flex-1 items-end" onPointerEnter={() => onActive(index)}>
              {bar.height === null ? null : (
                <div
                  className="min-h-[2px] w-full rounded-t-[4px] transition-[filter] duration-150 group-hover:brightness-90"
                  style={{ height: `${bar.height * 100}%`, background: bar.fill }}
                />
              )}
            </div>
          ))}
        </div>
        {marker ? (
          <div className="pointer-events-none absolute -top-6 bottom-0 border-l-[1.5px] border-dashed border-deep" style={{ left: `${marker.at * 100}%` }}>
            <span className={`absolute top-0 whitespace-nowrap text-[13px] font-medium text-deep ${marker.at > 0.6 ? 'right-2' : 'left-2'}`}>{marker.label}</span>
          </div>
        ) : null}
      </div>
      {xTicks.map((tick, index) => (
        <span
          key={tick.at}
          className={`absolute bottom-0 -translate-x-1/2 whitespace-nowrap ${index % 2 === 1 ? 'max-sm:hidden' : ''}`}
          style={{ left: `${tick.at * 100}%` }}
        >
          {tick.label}
        </span>
      ))}
    </div>
  );
}
