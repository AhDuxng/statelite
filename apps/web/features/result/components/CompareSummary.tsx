import type { ReactNode } from 'react';

interface CompareSummaryProps {
  title: string;
  note: string | null;
  emptyText: string | null;
  bars: ReactNode;
  moreLabel: string;
  onMore: () => void;
}

export function CompareSummary({ title, note, emptyText, bars, moreLabel, onMore }: CompareSummaryProps) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line p-5">
      <h2 className="m-0 text-[20px] font-medium text-deep">{title}</h2>
      {emptyText ? <p className="m-0 text-[14px] text-muted">{emptyText}</p> : bars}
      {note ? <p className="m-0 text-[14px] text-text2">{note}</p> : null}
      <button type="button" onClick={onMore} className="self-start border-0 bg-transparent p-0 text-[14px] text-primary-text underline underline-offset-4 hover:text-deep">
        {moreLabel}
      </button>
    </section>
  );
}
