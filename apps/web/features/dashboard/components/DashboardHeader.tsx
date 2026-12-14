import type { ReactNode } from 'react';

interface DashboardHeaderProps {
  title: string;
  lead: string;
  liveLabel: string;
  updated: string | null;
  windowPicker: ReactNode;
}

export function DashboardHeader({ title, lead, liveLabel, updated, windowPicker }: DashboardHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-6">
      <div className="flex max-w-[720px] flex-col gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="title-display m-0 text-[32px] md:text-[40px]">{title}</h1>
          <span className="inline-flex items-center gap-2 rounded-full bg-select px-3 py-1 text-[13px] font-medium text-deep">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60 motion-reduce:hidden" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary" />
            </span>
            {liveLabel}
          </span>
        </div>
        <p className="m-0 text-[15px] text-text2">{lead}</p>
        {updated ? <p className="num m-0 text-[13px] text-text3">{updated}</p> : null}
      </div>
      {windowPicker}
    </div>
  );
}
