import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Avatar } from '@/components/ui/Avatar';
import { smallButton } from '@/components/ui/buttonStyles';

export interface Column {
  label: string;
  className?: string;
  hidden?: boolean;
}

const cellBase = 'border-b border-line-soft px-3 py-4 align-middle transition-colors duration-150 group-hover:bg-panel/70 md:first:pl-5 md:last:pr-5 max-md:border-0 max-md:p-0 max-md:group-hover:bg-transparent';
const labelled =
  'max-md:grid max-md:grid-cols-[112px_minmax(0,1fr)] max-md:gap-3 max-md:before:text-[13px] max-md:before:text-text3 max-md:before:content-[attr(data-label)]';

export const dangerButton = `${smallButton} text-danger hover:border-danger hover:text-danger`;
export const resolveButton = `${smallButton} border-primary text-primary-text hover:bg-select hover:text-deep`;

export function AdminTable({ columns, children }: { columns: Column[]; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-white">
      <table className="w-full border-collapse text-[14px] max-md:block">
        <thead className="bg-panel max-md:hidden">
          <tr className="text-left text-[13px] text-text3">
            {columns.map((column) => (
              <th key={column.label} scope="col" className={`border-b border-line px-3 py-3 font-medium first:pl-5 last:pr-5 ${column.className ?? ''}`}>
                {column.hidden ? <span className="sr-only">{column.label}</span> : column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-md:block [&>tr:last-child>td]:border-b-0 [&>tr:last-child]:border-b-0">{children}</tbody>
      </table>
    </div>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <tr className="group max-md:flex max-md:flex-col max-md:gap-2.5 max-md:border-b max-md:border-line-soft max-md:px-4 max-md:py-4">{children}</tr>;
}

export function Cell({ label, className = '', children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <td data-label={label} className={`${cellBase} ${label ? labelled : ''} ${className}`}>
      {label ? <div className="min-w-0">{children}</div> : children}
    </td>
  );
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap justify-end gap-2 lg:flex-nowrap max-md:justify-start max-md:pt-1">{children}</div>;
}

type Tone = 'neutral' | 'teal' | 'danger';

const toneClass: Record<Tone, string> = {
  neutral: 'bg-line-soft text-text2',
  teal: 'bg-select text-deep',
  danger: 'bg-danger/10 text-danger',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium ${toneClass[tone]}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${tone === 'neutral' ? 'bg-text3' : 'bg-current'}`} />
      {children}
    </span>
  );
}

export function Email({ value }: { value: string }) {
  const at = value.indexOf('@');
  if (at < 0) return <>{value}</>;
  return (
    <>
      {value.slice(0, at)}
      <wbr />
      {value.slice(at)}
    </>
  );
}

export function Person({ email, fallback, note }: { email: string | null; fallback: string; note?: string | null }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <Avatar email={email} size="sm" />
      <div className="min-w-0 pt-[3px]">
        <p className="m-0 text-text2 [overflow-wrap:anywhere]">{email ? <Email value={email} /> : fallback}</p>
        {note ? <Muted>{note}</Muted> : null}
      </div>
    </div>
  );
}

export function Badges({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-1.5">{children}</div>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <p className="m-0 mt-1 text-[13px] text-text3">{children}</p>;
}

export function TableState({ loading, error, emptyText, children }: { loading: boolean; error: boolean; emptyText: string | null; children: ReactNode }) {
  const t = useTranslations('admin');
  if (loading) {
    return (
      <div aria-hidden="true" className="flex flex-col">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex items-center gap-6 border-b border-line-soft px-2 py-5">
            <div className="h-3.5 flex-[3] animate-pulse rounded bg-line-soft motion-reduce:animate-none" />
            <div className="h-3.5 flex-1 animate-pulse rounded bg-line-soft motion-reduce:animate-none max-md:hidden" />
            <div className="h-3.5 flex-1 animate-pulse rounded bg-line-soft motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    );
  }
  if (error) return <p className="m-0 rounded-lg bg-danger/10 p-4 text-[14px] text-danger">{t('loadError')}</p>;
  if (emptyText) return <p className="m-0 rounded-lg bg-panel p-4 text-[14px] text-text2">{emptyText}</p>;
  return <>{children}</>;
}
