interface NoticeListProps {
  title: string;
  items: string[];
}

export function NoticeList({ title, items }: NoticeListProps) {
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-line-strong bg-panel p-5" role="note">
      <h2 className="m-0 text-[16px] font-medium text-deep">{title}</h2>
      <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-[15px] text-text2">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}
