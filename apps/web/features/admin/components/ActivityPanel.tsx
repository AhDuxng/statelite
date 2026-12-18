import { useLocale, useTranslations } from 'next-intl';
import type { AdminStats } from '@statelite/api-client/types';
import { formatNumber } from '@/lib/format';
import { ActivityChart } from './ActivityChart';

export function ActivityPanel({ days }: { days: AdminStats['daily'] | undefined }) {
  const t = useTranslations('admin');
  const locale = useLocale();
  const threads = days?.reduce((sum, day) => sum + day.threads, 0) ?? 0;
  const comments = days?.reduce((sum, day) => sum + day.comments, 0) ?? 0;

  return (
    <section
      aria-labelledby="admin-activity-title"
      className="flex min-w-0 flex-col gap-5 rounded-2xl border border-line bg-white p-5 shadow-[0_12px_32px_-24px_rgba(21,94,101,0.45)] md:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="admin-activity-title" className="m-0 text-[20px] font-medium text-deep">
          {t('activityTitle')}
        </h2>
        {days ? (
          <p className="num m-0 text-[13px] text-text3">
            {t('activitySummary', { threads: formatNumber(threads, locale, 0), comments: formatNumber(comments, locale, 0) })}
          </p>
        ) : null}
      </div>
      {!days ? (
        <div aria-hidden="true" className="h-[236px] animate-pulse rounded-lg bg-panel motion-reduce:animate-none" />
      ) : threads + comments === 0 ? (
        <p className="m-0 flex h-[236px] items-center justify-center rounded-lg bg-panel px-6 text-center text-[14px] text-text2">{t('activityEmpty')}</p>
      ) : (
        <ActivityChart days={days} />
      )}
    </section>
  );
}
