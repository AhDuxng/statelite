export function StatLine({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="m-0 grid gap-x-8 gap-y-3 border-t border-line pt-4 sm:grid-cols-3">
      {items.map((item) => (
        <div key={item.label} className="flex items-baseline justify-between gap-3 sm:flex-col sm:gap-0.5">
          <dt className="text-[14px] text-muted">{item.label}</dt>
          <dd className="num m-0 text-[18px] font-medium text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
