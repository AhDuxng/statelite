export interface LegendItem {
  label: string;
  color: string;
  dashed?: boolean;
}

export function ToneLegend({ items }: { items: LegendItem[] }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[13px] text-text2">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={item.dashed ? 'w-4 border-t-[1.5px] border-dashed' : 'h-3 w-3 rounded-[3px]'} style={item.dashed ? { borderColor: item.color } : { background: item.color }} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
