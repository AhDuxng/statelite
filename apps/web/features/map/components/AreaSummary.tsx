import { Distribution } from './Distribution';

interface AreaSummaryProps {
  title: string;
  countText: string;
  medianLabel: string;
  medianValue: string;
  unit: string;
  emptyText: string | null;
  distribution: { p10: string; p50: string; p90: string; positions: [number, number, number] } | null;
}

export function AreaSummary(props: AreaSummaryProps) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="m-0 text-[18px] font-medium text-deep">{props.title}</h2>
        <span className="text-[13px] text-muted">{props.countText}</span>
      </div>
      {props.emptyText ? (
        <p className="m-0 text-[14px] text-muted">{props.emptyText}</p>
      ) : (
        <>
          <div className="flex flex-col">
            <span className="text-[13px] text-text3">{props.medianLabel}</span>
            <span className="num text-[36px] font-light leading-[1.1] text-primary-text">
              {props.medianValue} <span className="text-[14px] text-text3">{props.unit}</span>
            </span>
          </div>
          {props.distribution ? <Distribution {...props.distribution} /> : null}
        </>
      )}
    </section>
  );
}
