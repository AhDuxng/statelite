import { pageContainer } from '@/components/ui/buttonStyles';

interface DebugLogProps {
  title: string;
  lines: string[];
}

export function DebugLog({ title, lines }: DebugLogProps) {
  return (
    <section className={`${pageContainer} pb-10`}>
      <h2 className="m-0 mb-2 text-[15px] font-medium text-text3">{title}</h2>
      <pre className="m-0 max-h-72 overflow-auto rounded-lg bg-ink p-4 text-[12px] leading-[1.5] text-white">{lines.join('\n')}</pre>
    </section>
  );
}
