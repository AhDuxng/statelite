interface QoeItem {
  title: string;
  value: string;
  note: string;
}

export function QoeBlock({ items }: { items: QoeItem[] }) {
  if (items.length === 0) return null;
  return (
    <section className="grid gap-6 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.title} className="flex flex-col gap-1.5 rounded-xl border border-line p-5 transition-[border-color,box-shadow] duration-200 hover:border-line-strong hover:shadow-[0_8px_24px_-16px_rgba(11,20,24,0.35)]">
          <h2 className="m-0 text-[16px] font-medium text-text3">{item.title}</h2>
          <p className="num m-0 text-[32px] font-light text-primary-text">{item.value}</p>
          <p className="m-0 text-[13px] text-muted">{item.note}</p>
        </div>
      ))}
    </section>
  );
}
