export interface CompareBar {
  key: string;
  label: string;
  value: number;
  valueText: string;
  meta: string | null;
  highlight: boolean;
}

export function CompareBars({ bars }: { bars: CompareBar[] }) {
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  return (
    <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
      {bars.map((bar) => (
        <li key={bar.key} className="flex flex-col gap-1.5">
          <div className="flex justify-between gap-3 text-[14px]">
            <span className={bar.highlight ? 'font-medium text-ink' : 'text-text2'}>{bar.label}</span>
            <span className="num text-primary-text">{bar.valueText}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-line-soft">
            <div
              className={`h-full rounded-full ${bar.highlight ? 'bg-deep' : 'bg-primary'}`}
              style={{ width: `${Math.max(2, (bar.value / max) * 100)}%` }}
            />
          </div>
          {bar.meta ? <span className="text-[12px] text-muted">{bar.meta}</span> : null}
        </li>
      ))}
    </ul>
  );
}
