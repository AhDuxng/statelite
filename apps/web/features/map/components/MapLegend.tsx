interface MapLegendProps {
  title: string;
  colors: string[];
  low: string;
  high: string;
  gradient?: boolean;
  note?: string;
}

export function MapLegend({ title, colors, low, high, gradient = false, note }: MapLegendProps) {
  return (
    <div className="flex w-[200px] flex-col gap-1.5 rounded-lg bg-white/95 px-3 py-2.5 text-[12px] text-text3 shadow-sm">
      <span>{title}</span>
      {gradient ? (
        <div className="h-2.5 rounded-sm" style={{ background: `linear-gradient(to right, ${colors.join(', ')})` }} />
      ) : (
        <div className="flex h-2.5 overflow-hidden rounded-sm">
          {colors.map((color) => (
            <span key={color} className="flex-1" style={{ background: color }} />
          ))}
        </div>
      )}
      <div className="num flex justify-between">
        <span>{low}</span>
        <span>{high}</span>
      </div>
      {note ? <span className="text-[11px]">{note}</span> : null}
    </div>
  );
}
