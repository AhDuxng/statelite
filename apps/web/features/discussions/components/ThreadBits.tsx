import type { ReactNode } from 'react';
import { ClosedStatusIcon, LockIcon, OpenStatusIcon } from '@/components/ui/icons';
import { Link } from '@/i18n/navigation';

export function StatusIcon({ status, label }: { status: 'open' | 'closed'; label: string }) {
  return (
    <span role="img" aria-label={label} title={label} className={`mt-0.5 shrink-0 ${status === 'open' ? 'text-primary-text' : 'text-muted'}`}>
      {status === 'open' ? <OpenStatusIcon /> : <ClosedStatusIcon />}
    </span>
  );
}

export function StatusPill({ status, label }: { status: 'open' | 'closed'; label: string }) {
  return (
    <span
      className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[14px] font-medium ${
        status === 'open' ? 'bg-primary text-ink' : 'bg-line text-text2'
      }`}
    >
      {status === 'open' ? <OpenStatusIcon size={16} /> : <ClosedStatusIcon size={16} />}
      {label}
    </span>
  );
}

export function FlagPill({ children, locked = false }: { children: ReactNode; locked?: boolean }) {
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-full border border-line-strong px-2.5 text-[12px] font-medium text-text2">
      {locked ? <LockIcon size={12} /> : null}
      {children}
    </span>
  );
}

export function LabelChips({ labels }: { labels: { key: string; name: string; href?: string }[] }) {
  if (labels.length === 0) return null;
  return (
    <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {labels.map((label) => (
        <li key={label.key}>
          {label.href ? (
            <Link
              href={label.href}
              className="inline-flex h-6 items-center rounded-full bg-select px-2.5 text-[12px] font-medium text-deep hover:bg-scale-1 hover:text-deep"
            >
              {label.name}
            </Link>
          ) : (
            <span className="inline-flex h-6 items-center rounded-full bg-select px-2.5 text-[12px] font-medium text-deep">{label.name}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
