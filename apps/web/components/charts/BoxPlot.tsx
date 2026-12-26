import type { AxisTick } from './BarChart';
import { onMouseLeave } from './pointer';

export interface BoxShape {
  low: number;
  q1: number;
  median: number;
  q3: number;
  high: number;
  outliers: number[];
  // The tests themselves, when there are too few for a box.
  values: number[];
}

export interface BoxColumn {
  key: string;
  shape: BoxShape | null;
  fill: string;
  line: string;
  label: string;
  value?: string;
  note?: string;
  strong?: boolean;
  desktopOnly?: boolean;
}

interface BoxPlotProps {
  ariaLabel: string;
  height: number;
  columns: BoxColumn[];
  columnWidth?: { min: number; max: number };
  yTicks: AxisTick[];
  level: { at: number; color: string } | null;
  onActive: (index: number | null) => void;
}

const percent = (share: number) => `${share * 100}%`;
const centred = 'absolute left-1/2 -translate-x-1/2';

function Dot({ at, line, fill }: { at: number; line: string; fill: string }) {
  return <span className={`${centred} aspect-square w-[min(8px,60%)] translate-y-1/2 rounded-full border-[1.5px]`} style={{ bottom: percent(at), borderColor: line, background: fill }} />;
}

function Box({ shape, fill, line }: { shape: BoxShape; fill: string; line: string }) {
  const { low, q1, median, q3, high, outliers, values } = shape;
  const boxed = values.length === 0;
  return (
    <span className="absolute inset-y-0 left-1/2 w-[68%] max-w-[52px] -translate-x-1/2">
      {boxed ? (
        <>
          <span className={`${centred} border-l-[1.5px]`} style={{ bottom: percent(low), height: percent(high - low), borderColor: line }} />
          {[low, high].map((end, index) => (
            <span key={index} className={`${centred} w-1/2 translate-y-1/2 border-t-[1.5px]`} style={{ bottom: percent(end), borderColor: line }} />
          ))}
          <span className="absolute inset-x-0 min-h-[2px] rounded-[2px] border-[1.5px]" style={{ bottom: percent(q1), height: percent(q3 - q1), background: fill, borderColor: line }} />
        </>
      ) : null}
      {values.length === 1 ? null : <span className="absolute inset-x-0 translate-y-1/2 border-t-[2.5px] border-ink" style={{ bottom: percent(median) }} />}
      {outliers.map((at, index) => (
        <Dot key={index} at={at} line={line} fill="#FFFFFF" />
      ))}
      {values.map((at, index) => (
        <Dot key={index} at={at} line={line} fill={fill} />
      ))}
    </span>
  );
}

export function BoxPlot({ ariaLabel, height, columns, columnWidth, yTicks, level, onActive }: BoxPlotProps) {
  const track = columnWidth ? `minmax(${columnWidth.min}px, ${columnWidth.max}px)` : 'minmax(0, 1fr)';
  const grid = { display: 'grid', gridTemplateColumns: `repeat(${columns.length}, ${track})`, justifyContent: 'center' };
  return (
    <div role="img" aria-label={ariaLabel} className="num flex text-[12px] text-text3">
      <div className="relative mt-2.5 w-11 shrink-0" style={{ height }}>
        {yTicks.map((tick) => (
          <span key={tick.at} className="absolute right-2 translate-y-1/2 whitespace-nowrap" style={{ bottom: percent(tick.at) }}>
            {tick.label}
          </span>
        ))}
      </div>
      <div className={`min-w-0 flex-1 pt-2.5 ${columnWidth ? 'overflow-x-auto' : ''}`}>
        <div className="relative" style={{ minWidth: columnWidth ? columns.length * columnWidth.min : undefined }}>
          <div className="relative" style={{ height }}>
            {yTicks.map((tick) => (
              <span key={tick.at} className={`absolute inset-x-0 border-t ${tick.at === 0 ? 'border-line' : 'border-line-soft'}`} style={{ bottom: percent(tick.at) }} />
            ))}
            {level ? <span className="absolute inset-x-0 border-t-[1.5px] border-dashed" style={{ bottom: percent(level.at), borderColor: level.color }} /> : null}
            <div className="absolute inset-0" style={grid} onPointerLeave={onMouseLeave(() => onActive(null))}>
              {columns.map((column, index) => (
                <div key={column.key} className={`relative transition-colors duration-150 hover:bg-deep/5 ${column.strong ? 'bg-deep/[0.03]' : ''}`} onPointerEnter={() => onActive(index)}>
                  {column.shape ? <Box shape={column.shape} fill={column.fill} line={column.line} /> : null}
                </div>
              ))}
            </div>
          </div>
          <div className="pt-2" style={grid}>
            {columns.map((column) => (
              <div key={column.key} className={`flex min-w-0 flex-col items-center gap-0.5 ${columnWidth ? 'px-1 text-center' : ''}`}>
                <span className={`${columnWidth ? 'text-[13px] leading-tight' : 'whitespace-nowrap'} ${column.strong ? 'font-medium text-ink' : columnWidth ? 'text-text2' : ''} ${column.desktopOnly ? 'max-sm:invisible' : ''}`}>
                  {column.label}
                </span>
                {column.value ? <span className="text-[14px] font-medium text-ink">{column.value}</span> : null}
                {column.note ? <span>{column.note}</span> : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
