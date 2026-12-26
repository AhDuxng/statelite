import type { ReactNode } from 'react';

interface ResultHeaderProps {
  title: string;
  subtitle: string;
  actions: ReactNode;
}

export function ResultHeader({ title, subtitle, actions }: ResultHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-6">
      <div className="flex min-w-0 flex-col gap-2">
        <h1 className="title-display m-0 text-[32px] md:text-[40px]">{title}</h1>
        <p className="num m-0 text-[14px] text-text3">{subtitle}</p>
      </div>
      <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto sm:flex-wrap sm:justify-end">{actions}</div>
    </div>
  );
}
