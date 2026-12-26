import type { ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { AdminStats } from '@statelite/api-client/types';
import { CommentIcon, DocumentIcon, FlagIcon, PersonIcon, RefreshIcon } from '@/components/ui/icons';
import { formatNumber } from '@/lib/format';

export type AdminTab = 'reports' | 'series' | 'threads' | 'comments' | 'accounts';

interface Tile {
  tab: AdminTab;
  label: string;
  icon: ReactNode;
  value: number | undefined;
  detail: string[];
  alert: boolean;
}

export function StatNav({ stats, tab, onChange }: { stats: AdminStats | undefined; tab: AdminTab; onChange: (tab: AdminTab) => void }) {
  const t = useTranslations('admin');
  const locale = useLocale();
  const count = (value: number) => formatNumber(value, locale, 0);
  const waiting = (key: AdminTab, label: string, icon: ReactNode, value: number | undefined): Tile => ({
    tab: key,
    label,
    icon,
    value,
    detail: value === undefined ? [] : [value > 0 ? t('needsAction') : t('nothingOpen')],
    alert: value !== undefined && value > 0,
  });
  const tiles: Tile[] = [
    waiting('reports', t('tabReports'), <FlagIcon size={18} />, stats?.openReports),
    waiting('series', t('tabSeries'), <RefreshIcon size={18} />, stats?.openSeriesRequests),
    {
      tab: 'threads',
      label: t('tabThreads'),
      icon: <DocumentIcon size={18} />,
      value: stats?.threads.total,
      detail: stats
        ? [t('statNew', { count: count(stats.threads.new7Days) }), t('statHidden', { count: count(stats.threads.hidden) }), t('statLocked', { count: count(stats.threads.locked) })]
        : [],
      alert: false,
    },
    {
      tab: 'comments',
      label: t('tabComments'),
      icon: <CommentIcon size={18} />,
      value: stats?.comments.total,
      detail: stats ? [t('statNew', { count: count(stats.comments.new7Days) }), t('statHidden', { count: count(stats.comments.hidden) })] : [],
      alert: false,
    },
    {
      tab: 'accounts',
      label: t('tabAccounts'),
      icon: <PersonIcon size={18} />,
      value: stats?.accounts.total,
      detail: stats ? [t('statNew', { count: count(stats.accounts.new7Days) }), t('statBanned', { count: count(stats.accounts.banned) })] : [],
      alert: false,
    },
  ];

  return (
    <nav aria-label={t('overview')} className="grid min-w-0 grid-cols-6 gap-px overflow-hidden rounded-2xl border border-line bg-line">
      {tiles.map((tile, index) => {
        const on = tile.tab === tab;
        const chip = tile.alert ? 'bg-danger/10 text-danger' : on ? 'bg-primary text-ink' : 'bg-select text-primary-text';
        return (
          <button
            key={tile.tab}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(tile.tab)}
            className={`flex min-w-0 flex-col items-start justify-between gap-3 p-4 text-left transition-colors duration-200 md:p-6 ${index < 2 ? 'col-span-3' : index === tiles.length - 1 ? 'col-span-6 sm:col-span-2' : 'col-span-3 sm:col-span-2'} ${
              on ? 'bg-select' : 'bg-white hover:bg-panel'
            }`}
          >
            <span className="flex w-full items-center justify-between gap-3">
              <span className={`text-[14px] ${on ? 'font-medium text-deep' : 'text-text2'}`}>{tile.label}</span>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-200 ${chip}`}>{tile.icon}</span>
            </span>
            <span className="flex flex-col gap-1.5">
              {tile.value === undefined ? (
                <span aria-hidden="true" className="my-1 h-9 w-16 animate-pulse rounded bg-line-soft motion-reduce:animate-none md:h-11" />
              ) : (
                <span className={`text-[36px] font-light leading-none tracking-[-0.02em] md:text-[48px] ${tile.alert ? 'text-danger' : on ? 'text-deep' : 'text-primary-text'}`}>
                  {count(tile.value)}
                </span>
              )}
              <span className={`flex min-h-5 flex-wrap gap-x-1 text-[13px] leading-snug ${tile.alert ? 'font-medium text-danger' : 'text-text3'}`}>
                {tile.detail.map((part, i) => (
                  <span key={part} className="whitespace-nowrap">
                    {i > 0 ? '- ' : ''}
                    {part}
                  </span>
                ))}
              </span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
