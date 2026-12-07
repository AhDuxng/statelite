import { pageContainer } from '@/components/ui/buttonStyles';

interface FaqProps {
  title: string;
  items: { question: string; answer: string }[];
}

export function Faq({ title, items }: FaqProps) {
  return (
    <section className={`${pageContainer} py-12`}>
      <h2 className="title-display m-0 mb-6 text-[26px]">{title}</h2>
      <div className="grid items-start gap-x-12 md:grid-cols-2">
        {items.map((item) => (
          <details key={item.question} className="group border-b border-line">
            <summary className="flex cursor-pointer items-center gap-3 py-4 text-[17px] font-medium text-primary-text hover:text-deep">
              <span
                aria-hidden="true"
                className="inline-block text-[11px] transition-transform duration-200 ease-[var(--ease-out)] group-open:rotate-90"
              >
                ▶
              </span>
              {item.question}
            </summary>
            <p className="m-0 pb-4 pl-6 text-text2">{item.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
