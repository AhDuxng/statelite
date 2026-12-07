interface FitForListProps {
  title: string;
  items: { name: string; verdict: string; rating: 'good' | 'fair' | 'poor' | 'unknown' }[];
}

const ratingClass = {
  good: 'text-deep',
  fair: 'text-primary-text',
  poor: 'text-danger',
  unknown: 'text-muted',
};

export function FitForList({ title, items }: FitForListProps) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="m-0 text-[20px] font-medium text-deep">{title}</h2>
      <ul className="m-0 flex list-none flex-col p-0">
        {items.map((item) => (
          <li key={item.name} className="flex justify-between gap-3 border-b border-line-soft py-3 text-[15px]">
            <span className="text-text2">{item.name}</span>
            <span className={`font-medium ${ratingClass[item.rating]}`}>{item.verdict}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
