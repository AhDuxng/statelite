export interface PrimaryMetric {
  label: string;
  value: string;
  secondary?: string;
  unit: string;
}

interface PrimaryMetricsProps {
  ariaLabel: string;
  items: PrimaryMetric[];
}

export function PrimaryMetrics({ ariaLabel, items }: PrimaryMetricsProps) {
  return (
    <section aria-label={ariaLabel} className="grid grid-cols-2 border-y border-line md:grid-cols-4">
      {items.map((item, index) => (
        <div
          key={item.label}
          className={`flex flex-col gap-1 px-1 py-5 md:px-6 ${index > 0 ? 'md:border-l md:border-line' : ''} ${index % 2 === 1 ? 'border-l border-line pl-4 md:pl-6' : ''}`}
        >
          <span className="text-[14px] text-text3">{item.label}</span>
          <span className="num text-[40px] font-light leading-[1.1] text-primary-text md:text-[48px]">
            {item.value}
            {item.secondary ? <span className="text-[24px] text-text3"> / {item.secondary}</span> : null}
          </span>
          <span className="text-[13px] text-muted">{item.unit}</span>
        </div>
      ))}
    </section>
  );
}
