export type ExperienceTone = 'strong' | 'normal' | 'muted' | 'bad';

export interface ExperienceItem {
  name: string;
  value: string;
  detail: string | null;
  tone: ExperienceTone;
}

const toneClass: Record<ExperienceTone, string> = {
  strong: 'text-deep',
  normal: 'text-primary-text',
  muted: 'text-text2',
  bad: 'text-danger',
};

export function ExperienceList({ title, items, wide = false }: { title: string; items: ExperienceItem[]; wide?: boolean }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="m-0 text-[20px] font-medium text-deep">{title}</h2>
      <ul className={`m-0 flex list-none flex-col border-t border-line p-0 ${wide ? 'md:grid md:grid-cols-2 md:gap-x-12' : ''}`}>
        {items.map((item) => (
          <li key={item.name} className="flex min-h-[60px] items-center justify-between gap-4 border-b border-line-soft py-2.5 text-[15px]">
            <span className="flex min-w-0 flex-col">
              <span className="text-ink">{item.name}</span>
              {item.detail ? <span className="text-[13px] text-text3">{item.detail}</span> : null}
            </span>
            <span className={`num shrink-0 text-[17px] font-medium ${toneClass[item.tone]}`}>{item.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
