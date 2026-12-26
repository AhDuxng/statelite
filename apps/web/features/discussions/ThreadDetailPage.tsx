import { cache, Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { ThreadDetail } from '@statelite/api-client/types';
import { ArrowIcon } from '@/components/ui/icons';
import { pageContainer } from '@/components/ui/buttonStyles';
import { AccountBar } from '@/features/account/AccountBar';
import { Link } from '@/i18n/navigation';
import { formatDateTime, formatMs, formatNumber } from '@/lib/format';
import { serverGet } from '@/lib/serverApi';
import { PostBody, PostCard } from './components/PostCard';
import { ResultSummary } from './components/ResultSummary';
import { FlagPill, LabelChips, StatusPill } from './components/ThreadBits';
import { ReplyCard } from './ReplyCard';
import { ReplyForm } from './ReplyForm';
import { ThreadActions } from './ThreadActions';
import { authorName, formatRelative } from './lib/discussions';

export const loadThread = cache(async (id: string) => {
  if (!/^[0-9]{1,18}$/.test(id)) return null;
  const response = await serverGet<ThreadDetail>(`/v1/threads/${id}`, { forwardCookie: true });
  if (response.status === 404) return null;
  return response;
});

export async function ThreadDetailPage({ id, locale }: { id: string; locale: string }) {
  const t = await getTranslations('discussions');
  const common = await getTranslations('common');
  const response = await loadThread(id);
  if (!response) notFound();
  const detail = response.data;
  if (!detail) {
    return (
      <main className={`${pageContainer} py-14`}>
        <p className="m-0 text-[15px] text-text2">{t('errors.internal')}</p>
      </main>
    );
  }
  const { thread, viewer } = detail;
  const now = Date.now();
  const authorLabels = { anonymous: t('anonymous'), deleted: t('deletedAccount'), member: t('member'), you: t('you') };
  const ms = (v: number | null | undefined) => (typeof v === 'number' ? `${formatMs(v, locale)} ${common('ms')}` : common('dash'));
  const mbps = (v: number | null | undefined) => (typeof v === 'number' ? `${formatNumber(v, locale, 1)} ${common('mbps')}` : common('dash'));
  const r = thread.result;
  const place = (locale === 'en' ? r.provinceNameEn : r.provinceNameVi) ?? r.provinceNameVi ?? r.countryCode ?? common('unknown');
  const rows = [
    { label: t('place'), value: place },
    { label: t('server'), value: r.nodeName },
    { label: t('dl'), value: mbps(r.dlMbps) },
    { label: t('ul'), value: mbps(r.ulMbps) },
    { label: t('rttIdle'), value: ms(r.rttIdleMs) },
    {
      label: t('rttLoaded'),
      value: typeof r.rttLoadedDlMs === 'number' || typeof r.rttLoadedUlMs === 'number' ? `${formatMs(r.rttLoadedDlMs, locale)} / ${ms(r.rttLoadedUlMs)}` : common('dash'),
    },
    { label: t('jitter'), value: ms(r.jitterMs) },
    { label: t('pdv'), value: ms(r.pdvMs) },
    { label: t('loss'), value: typeof r.lossIdlePct === 'number' ? `${formatNumber(r.lossIdlePct, locale, 2)}%` : common('dash') },
  ];
  if (typeof r.accessRttMs === 'number' && typeof r.popRttMs === 'number') {
    rows.push({ label: t('path'), value: `${formatMs(r.accessRttMs, locale)} + ${ms(r.popRttMs)}` });
  }
  const header = (author: typeof thread.author, mine: boolean, createdAt: string, edited: string | null, badges: string[]) => ({
    name: authorName(author, mine, authorLabels),
    email: author.anonymous || author.deleted ? null : (author.email ?? null),
    time: formatRelative(createdAt, locale, now),
    timeIso: createdAt,
    edited,
    badges,
  });

  return (
    <main className={`${pageContainer} flex animate-fade-up flex-col gap-8 py-10 md:py-14`}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link href="/discussions" className="flex items-center gap-1.5 text-[14px] text-primary-text hover:text-deep">
          <span className="rotate-180">
            <ArrowIcon />
          </span>
          {t('back')}
        </Link>
        <Suspense fallback={null}>
          <AccountBar />
        </Suspense>
      </div>

      <header className="flex flex-col gap-4 border-b border-line pb-6">
        <h1 className="title-display m-0 text-[28px] leading-tight md:text-[36px]">{thread.title}</h1>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <StatusPill status={thread.status} label={thread.status === 'open' ? t('statusOpen') : t('statusClosed')} />
            {thread.locked ? <FlagPill locked>{t('lockedBadge')}</FlagPill> : null}
            {thread.hidden ? <FlagPill>{t('hiddenBadge')}</FlagPill> : null}
            <span className="text-[14px] text-text3">
              {t('openedNoId', { time: formatRelative(thread.createdAt, locale, now), author: authorName(thread.author, thread.mine, authorLabels) })}
              {' - '}
              {t('comments', { count: thread.commentCount })}
            </span>
          </div>
          <ThreadActions
            threadId={thread.id}
            status={thread.status}
            locked={thread.locked}
            hidden={thread.hidden}
            canEdit={viewer.canEdit}
            canModerate={viewer.canModerate}
            canReport={viewer.signedIn && !thread.mine}
            initial={{ title: thread.title, body: thread.body ?? '', labels: thread.labels, anonymous: thread.author.anonymous }}
          />
        </div>
        <LabelChips labels={thread.labels.map((label) => ({ key: label, name: t(`labels.${label}`), href: `/discussions?label=${label}` }))} />
      </header>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-12 lg:gap-y-6">
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <PostCard header={header(thread.author, thread.mine, thread.createdAt, null, [])}>
            <PostBody text={thread.body ?? ''} />
          </PostCard>
        </div>
        <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <ResultSummary
            title={t('resultH')}
            testedAt={t('testedAt', { time: formatDateTime(r.testedAt, locale) })}
            ariaLabel={t('metricsAria')}
            rows={rows}
            resultHref={detail.result ? `/result/${r.shareId}` : null}
            resultLabel={t('viewResult')}
            csvHref={`/v1/threads/${thread.id}/samples.csv`}
            csvLabel={t('samplesCsv')}
            csvNote={t('samplesNote')}
            missing={detail.result ? null : t('resultMissing')}
          />
        </aside>
        <section className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-2" aria-labelledby="repliesHeading">
          <h2 id="repliesHeading" className="m-0 mt-4 text-[18px] font-medium text-ink">
            {t('repliesH')} <span className="num font-normal text-text3">{detail.comments.length}</span>
          </h2>
          {detail.comments.length === 0 ? <p className="m-0 text-[14px] text-text3">{t('noReplies')}</p> : null}
          <ol className="m-0 flex flex-col gap-4 p-0">
            {detail.comments.map((comment) => (
              <ReplyCard
                key={comment.id}
                id={comment.id}
                body={comment.body}
                anonymous={comment.author.anonymous}
                mine={comment.mine}
                hidden={comment.hidden}
                canModerate={viewer.canModerate}
                signedIn={viewer.signedIn}
                header={header(comment.author, comment.mine, comment.createdAt, comment.editedAt ? t('edited') : null, comment.hidden ? [t('hiddenBadge')] : [])}
              />
            ))}
          </ol>
          <Suspense fallback={null}>
            <ReplyForm threadId={thread.id} locked={thread.locked} canComment={viewer.canComment} signedIn={viewer.signedIn} />
          </Suspense>
        </section>
      </div>
    </main>
  );
}
