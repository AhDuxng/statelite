interface LossDirectionProps {
  title: string;
  items: { label: string; value: string }[];
}

export function LossDirection({ title, items }: LossDirectionProps) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="m-0 text-[16px] font-medium text-deep">{title}</h3>
      <dl className="m-0 flex flex-wrap gap-x-8 gap-y-1.5 text-[14px]">
        {items.map((item) => (
          <div key={item.label} className="flex items-baseline gap-2">
            <dt className="text-text2">{item.label}</dt>
            <dd className="num m-0 text-[17px] font-medium text-ink">{item.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
