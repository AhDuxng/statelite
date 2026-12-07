import type { ReactNode } from 'react';
import { pageContainer } from '@/components/ui/buttonStyles';

interface ProsePageProps {
  title: string;
  lead?: string;
  children: ReactNode;
}

export function ProsePage({ title, lead, children }: ProsePageProps) {
  return (
    <main className={`${pageContainer} py-10 md:py-16`}>
      <div className="flex max-w-[860px] animate-fade-up flex-col gap-8">
        <header className="flex flex-col gap-4">
          <h1 className="title-display m-0 text-[32px] md:text-[40px]">{title}</h1>
          {lead ? <p className="m-0 text-[18px] text-text2">{lead}</p> : null}
        </header>
        {children}
      </div>
    </main>
  );
}

export function ProseSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-6">
      <h2 className="m-0 text-[22px] font-medium text-deep">{title}</h2>
      <div className="flex flex-col gap-3 text-[16px] leading-[1.6] text-text2">{children}</div>
    </section>
  );
}
