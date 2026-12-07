import { Link } from '@/i18n/navigation';

interface ProvinceListProps {
  title: string;
  emptyText: string;
  items: { slug: string; name: string; value: string }[];
}

export function ProvinceList({ title, emptyText, items }: ProvinceListProps) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="title-display m-0 text-[26px]">{title}</h2>
      {items.length === 0 ? <p className="m-0 text-muted">{emptyText}</p> : null}
      <ul className="m-0 grid list-none gap-x-8 p-0 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.slug}>
            <Link href={`/map/${item.slug}`} className="flex justify-between gap-3 border-b border-line-soft px-2 py-3 text-[15px] text-ink hover:bg-panel hover:text-deep">
              <span>{item.name}</span>
              <span className="num text-primary-text">{item.value}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
