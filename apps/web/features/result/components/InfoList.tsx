interface InfoListProps {
  title: string;
  rows: { key: string; value: string }[];
}

export function InfoList({ title, rows }: InfoListProps) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="m-0 text-[20px] font-medium text-deep">{title}</h2>
      <dl className="m-0 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((row) => (
          <div key={row.key} className="flex flex-col gap-0.5 border-b border-line-soft py-3">
            <dt className="text-[13px] text-text3">{row.key}</dt>
            <dd className="m-0 text-[15px] text-ink">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
