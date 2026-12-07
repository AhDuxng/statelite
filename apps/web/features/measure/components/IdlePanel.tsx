import { Gauge } from './Gauge';

interface IdlePanelProps {
  gaugeLabel: string;
  startLabel: string;
  startAria: string;
  hint: string;
  disabled: boolean;
  metrics: { label: string; value: string }[];
  onStart: () => void;
}

export function IdlePanel({ gaugeLabel, startLabel, startAria, hint, disabled, metrics, onStart }: IdlePanelProps) {
  return (
    <div className="flex flex-1 animate-fade-in flex-col items-center justify-center gap-7">
      <div className="flex w-full justify-center">
        <Gauge ariaLabel={gaugeLabel} width={440}>
          <button
            type="button"
            onClick={onStart}
            disabled={disabled}
            aria-label={startAria}
            className="absolute left-1/2 top-[60%] aspect-square w-[36.67%] -translate-x-1/2 -translate-y-1/2 rounded-full border-0 bg-primary font-display text-[22px] font-medium xl:text-[30px] tracking-[0.08em] text-ink shadow-[0_0_0_0_rgba(57,172,182,0.35)] duration-200 hover:scale-[1.04] hover:bg-primary-hover hover:shadow-[0_0_0_10px_rgba(57,172,182,0.15)] active:scale-[0.97] disabled:scale-100 disabled:opacity-60 disabled:shadow-none sm:text-[26px]"
          >
            {startLabel}
          </button>
          <span className="absolute inset-x-0 bottom-1.5 text-center text-[13px] text-muted">{hint}</span>
        </Gauge>
      </div>
      <dl className="m-0 grid w-full grid-cols-3 border-y border-line">
        {metrics.map((metric, index) => (
          <div key={metric.label} className={`py-3.5 text-center ${index > 0 ? 'border-l border-line' : ''}`}>
            <dt className="text-[13px] text-text3">{metric.label}</dt>
            <dd className="num m-0 text-[22px]">{metric.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
