export interface Kpi {
  label: string;
  value: string;
  unit: string;
}

export function KpiGrid({ ariaLabel, items }: { ariaLabel: string; items: Kpi[] }) {
  return (
    <section aria-label={ariaLabel} className="grid min-w-0 grid-cols-2 grid-rows-2 overflow-hidden rounded-2xl border border-line">
      {items.map((item, index) => (
        <div
          key={item.label}
          className={`flex min-w-0 flex-col justify-center gap-1 p-5 transition-colors duration-200 hover:bg-panel md:p-6 ${index % 2 === 1 ? 'border-l border-line' : ''} ${index > 1 ? 'border-t border-line' : ''}`}
        >
          <span className="text-[14px] text-text3">{item.label}</span>
          <span className="num truncate text-[40px] font-light leading-[1.1] text-primary-text md:text-[44px]">{item.value}</span>
          <span className="text-[13px] text-muted">{item.unit}</span>
        </div>
      ))}
    </section>
  );
}
