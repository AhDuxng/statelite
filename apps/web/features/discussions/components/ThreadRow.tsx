import { CommentIcon } from '@/components/ui/icons';
import { Link } from '@/i18n/navigation';
import { FlagPill, LabelChips, StatusIcon } from './ThreadBits';

export interface ThreadRowData {
  id: number;
  title: string;
  status: 'open' | 'closed';
  statusLabel: string;
  locked: string | null;
  meta: string;
  labels: { key: string; name: string; href: string }[];
  place: { name: string; href: string | null } | null;
  metrics: { label: string; value: string }[];
  comments: { count: number; label: string };
}

export function ThreadRow({ row }: { row: ThreadRowData }) {
  return (
    <li className="flex gap-3 border-t border-line px-4 py-4 first:border-t-0 hover:bg-panel md:px-5">
      <StatusIcon status={row.status} label={row.statusLabel} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <Link href={`/discussions/${row.id}`} className="text-[17px] font-medium leading-snug text-ink hover:text-deep">
            {row.title}
          </Link>
          {row.locked ? <FlagPill locked>{row.locked}</FlagPill> : null}
          <LabelChips labels={row.labels} />
        </div>
        <p className="m-0 text-[13px] text-text3">{row.meta}</p>
        <p className="num m-0 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-text2">
          {row.place ? (
            row.place.href ? (
              <Link href={row.place.href} className="text-text2 underline decoration-line-strong underline-offset-4 hover:text-deep">
                {row.place.name}
              </Link>
            ) : (
              <span>{row.place.name}</span>
            )
          ) : null}
          {row.metrics.map((metric) => (
            <span key={metric.label}>
              <span className="text-text3">{metric.label}</span> {metric.value}
            </span>
          ))}
        </p>
      </div>
      {row.comments.count > 0 ? (
        <Link
          href={`/discussions/${row.id}`}
          aria-label={row.comments.label}
          className="flex h-7 shrink-0 items-center gap-1.5 self-start text-[14px] text-text2 hover:text-deep"
        >
          <CommentIcon />
          <span className="num">{row.comments.count}</span>
        </Link>
      ) : null}
    </li>
  );
}
