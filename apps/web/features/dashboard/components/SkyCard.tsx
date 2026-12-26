import type { ReactNode } from 'react';
import { Disclosure } from '@/components/ui/Disclosure';

interface SkyCardProps {
  labels: {
    title: string;
    unit: string;
    detail: string;
    noteLabel: string;
    note: string;
    status: string | null;
  };
  count: string;
  placePicker: ReactNode;
}

export function SkyCard({ labels, count, placePicker }: SkyCardProps) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="m-0 text-[22px] font-medium text-deep">{labels.title}</h2>
      <div>{placePicker}</div>
      <div className="flex flex-col gap-1 rounded-xl border border-line bg-white px-4 py-3.5">
        <div className="flex items-baseline gap-2.5">
          <span className="num text-[48px] font-light leading-none text-primary-text">{count}</span>
          <span className="text-[14px] text-text2">{labels.unit}</span>
        </div>
        <span className="text-[13px] text-text3">{labels.detail}</span>
      </div>
      {labels.status ? (
        <p className="m-0 text-[14px] text-text2" role="status">
          {labels.status}
        </p>
      ) : null}
      <Disclosure label={labels.noteLabel}>
        <p className="m-0">{labels.note}</p>
      </Disclosure>
    </section>
  );
}
