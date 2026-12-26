import type { ReactNode } from 'react';
import { ChevronIcon } from './icons';

export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1.5 text-[14px] text-primary-text hover:text-deep [&::-webkit-details-marker]:hidden">
        <span className="shrink-0 -rotate-90 transition-transform duration-200 ease-[var(--ease-out)] group-open:rotate-0">
          <ChevronIcon size={16} />
        </span>
        {label}
      </summary>
      <div className="flex max-w-[72ch] flex-col gap-2 pb-1 pl-[22px] pt-1 text-[14px] leading-relaxed text-text2">{children}</div>
    </details>
  );
}
