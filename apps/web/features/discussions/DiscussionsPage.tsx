import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import type { ThreadPage, ThreadSummary } from '@statelite/api-client/types';
import { ClosedStatusIcon, DownloadIcon, OpenStatusIcon } from '@/components/ui/icons';
import { pageContainer, quietButton } from '@/components/ui/buttonStyles';
import { AccountBar } from '@/features/account/AccountBar';
import { Link } from '@/i18n/navigation';
import { formatMs, formatNumber } from '@/lib/format';
import { serverGet } from '@/lib/serverApi';
import { ThreadFilters } from './ThreadFilters';
import { ThreadRow, type ThreadRowData } from './components/ThreadRow';
import { authorName, formatRelative, threadQueryString, type ThreadQuery } from './lib/discussions';

function placeName(thread: ThreadSummary, locale: string): string | null {
  const r = thread.result;
  return (locale === 'en' ? r.provinceNameEn : r.provinceNameVi) ?? r.provinceNameVi ?? r.countryCode ?? null;
}

export async function DiscussionsPage({ query, locale }: { query: ThreadQuery; locale: string }) {
  const t = await getTranslations('discussions');
  const common = await getTranslations('common');
  const apiQuery = threadQueryString(query);
  const response = await serverGet<ThreadPage>(`/v1/threads${apiQuery}`, { forwardCookie: true });
  const data = response.data;
  const now = Date.now();
  const authorLabels = { anonymous: t('anonymous'), deleted: t('deletedAccount'), member: t('member'), you: t('you') };

  const rows: ThreadRowData[] = (data?.items ?? []).map((thread) => {
    const place = placeName(thread, locale);
    return {
      id: thread.id,
      title: thread.title,
      status: thread.status,
      statusLabel: thread.status === 'open' ? t('statusOpen') : t('statusClosed'),
      locked: thread.locked ? t('lockedBadge') : null,
      meta: t('openedNoId', { time: formatRelative(thread.createdAt, locale, now), author: authorName(thread.author, thread.mine, authorLabels) }),
      labels: thread.labels.map((label) => ({
        key: label,
        name: t(`labels.${label}`),
        href: `/discussions${threadQueryString(query, { label })}`,
      })),
      place: place
        ? { name: place, href: thread.result.provinceCode ? `/discussions${threadQueryString(query, { province: thread.result.provinceCode })}` : null }
        : null,
      metrics: [
        { label: t('dlShort'), value: `${formatNumber(thread.result.dlMbps, locale, 0)} ${common('mbps')}` },
        { label: t('ulShort'), value: `${formatNumber(thread.result.ulMbps, locale, 0)} ${common('mbps')}` },
        { label: t('rttShort'), value: `${formatMs(thread.result.rttIdleMs, locale)} ${common('ms')}` },
      ],
      comments: { count: thread.commentCount, label: t('comments', { count: thread.commentCount }) },
    };
  });

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const provinceName = query.province ? (data?.items.find((item) => item.result.provinceCode === query.province) ?? null) : null;
  const hasFilter = Boolean(query.label || query.province || query.q);
  const tab = (status: 'open' | 'closed', count: number) => {
    const on = query.status === status;
    return (
      <Link
        href={`/discussions${threadQueryString(query, { status })}`}
        aria-current={on ? 'page' : undefined}
        className={`flex items-center gap-1.5 text-[15px] ${on ? 'font-medium text-ink' : 'text-text2 hover:text-deep'}`}
      >
        {status === 'open' ? <OpenStatusIcon size={16} /> : <ClosedStatusIcon size={16} />}
        {status === 'open' ? t('openCount', { count }) : t('closedCount', { count })}
      </Link>
    );
  };

  return (
    <main className={`${pageContainer} flex animate-fade-up flex-col gap-8 py-10 md:py-14`}>
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="flex max-w-[68ch] flex-col gap-3">
          <h1 className="title-display m-0 text-[32px] md:text-[40px]">{t('h1')}</h1>
          <p className="m-0 text-[16px] leading-relaxed text-text2">{t('lead')}</p>
        </div>
        <Suspense fallback={null}>
          <AccountBar />
        </Suspense>
      </div>

      <Suspense fallback={null}>
        <ThreadFilters query={query} />
      </Suspense>

      {hasFilter ? (
        <div className="-mt-3 flex flex-wrap items-center gap-3 text-[14px] text-text2">
          {query.province ? <span>{provinceName ? placeName(provinceName, locale) : query.province}</span> : null}
          {query.label ? <span>{t(`labels.${query.label}`)}</span> : null}
          {query.q ? <span>"{query.q}"</span> : null}
          <Link href="/discussions" className="text-primary-text underline underline-offset-4 hover:text-deep">
            {t('clear')}
          </Link>
        </div>
      ) : null}

      <section className="overflow-hidden rounded-xl border border-line">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel px-4 py-3 md:px-5">
          <div className="flex flex-wrap items-center gap-5">
            {tab('open', data?.openCount ?? 0)}
            {tab('closed', data?.closedCount ?? 0)}
          </div>
          <a href={`/v1/threads.csv${threadQueryString(query, {}, false)}`} download className="flex items-center gap-1.5 text-[14px] text-primary-text hover:text-deep" title={t('csvNote')}>
            <DownloadIcon />
            {t('csv')}
          </a>
        </div>
        {!data ? (
          <p className="m-0 px-5 py-10 text-center text-[15px] text-text2">{t('errors.internal')}</p>
        ) : rows.length === 0 ? (
          <p className="m-0 px-5 py-10 text-center text-[15px] text-text2">{hasFilter || query.status !== 'open' ? t('empty') : t('emptyAll')}</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {rows.map((row) => (
              <ThreadRow key={row.id} row={row} />
            ))}
          </ul>
        )}
      </section>

      {pages > 1 ? (
        <nav className="flex items-center justify-center gap-4 text-[15px]" aria-label={t('pageOf', { page: query.page, pages })}>
          {query.page > 1 ? (
            <Link href={`/discussions${threadQueryString(query, { page: query.page - 1 })}`} className={quietButton}>
              {t('prevPage')}
            </Link>
          ) : null}
          <span className="num text-text2">{t('pageOf', { page: query.page, pages })}</span>
          {query.page < pages ? (
            <Link href={`/discussions${threadQueryString(query, { page: query.page + 1 })}`} className={quietButton}>
              {t('nextPage')}
            </Link>
          ) : null}
        </nav>
      ) : null}

      <p className="m-0 text-[14px] text-text2">
        {t('howTo')}{' '}
        <Link href="/history" className="text-primary-text underline underline-offset-4 hover:text-deep">
          {t('historyLink')}
        </Link>
      </p>
    </main>
  );
}
