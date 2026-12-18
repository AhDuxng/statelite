import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { SessionResult } from '@statelite/api-client/types';
import { pageContainer, quietButton } from '@/components/ui/buttonStyles';
import { CommentIcon } from '@/components/ui/icons';
import { StartDiscussion } from '@/features/discussions/StartDiscussion';
import { AgainLink } from '@/features/result/AgainLink';
import { CompareFeature } from '@/features/result/CompareFeature';
import { InfoList } from '@/features/result/components/InfoList';
import { NoticeList } from '@/features/result/components/NoticeList';
import { PendingView } from '@/features/result/components/PendingView';
import { QoeBlock } from '@/features/result/components/QoeBlock';
import { ResultHeader } from '@/features/result/components/ResultHeader';
import { InsightsAside } from '@/features/result/InsightsAside';
import { loadShare } from '@/features/result/loadShare';
import { flagKeys, provinceName } from '@/features/result/lib/resultView';
import { DeleteButton, HidePointToggle } from '@/features/result/OwnerActions';
import { PendingRefresher } from '@/features/result/PendingRefresher';
import { ResultExport } from '@/features/result/ResultExport';
import { ResultMetricsPanel } from '@/features/result/ResultMetricsPanel';
import { ResultTimeline } from '@/features/result/ResultTimeline';
import { ShareFeature } from '@/features/result/ShareFeature';
import { Link } from '@/i18n/navigation';
import { formatDateTime, formatNumber, formatSeconds } from '@/lib/format';

interface PageProps {
  params: Promise<{ locale: string; shareId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, shareId } = await params;
  const t = await getTranslations({ locale, namespace: 'meta' });
  const state = await loadShare(shareId, false);
  if (state.kind !== 'ready') return { title: t('defaultTitle'), robots: { index: false } };
  const dl = state.result.metrics.dlMbpsSteady ?? state.result.metrics.dlMbpsMean;
  const title = t('resultTitle', { dl: formatNumber(dl, locale, 0) });
  return { title: { absolute: title }, openGraph: { title }, twitter: { card: 'summary_large_image', title }, robots: { index: false } };
}

function connectionLabel(value: string | null | undefined, t: (key: string) => string): string | null {
  if (value === 'wifi') return t('connWifi');
  if (value === 'ethernet') return t('connEthernet');
  if (value === 'cellular') return t('connCellular');
  return null;
}

function locSourceLabel(value: string | null | undefined, t: (key: string) => string): string | null {
  if (value === 'gps') return t('locSourceGps');
  if (value === 'network') return t('locSourceNetwork');
  if (value === 'pin') return t('locSourcePin');
  if (value === 'province') return t('locSourceProvince');
  return null;
}

async function ResultBody({ result, locale }: { result: SessionResult; locale: string }) {
  const t = await getTranslations('result');
  const common = await getTranslations('common');
  const discussT = await getTranslations('discussions');
  const province = provinceName(result, locale);
  const owner = result.isOwner && result.sessionId ? result.sessionId : null;
  const join = (parts: (string | null | undefined)[]) => [...new Set(parts.filter(Boolean))].join(' - ') || common('dash');
  const m = result.metrics;

  const subtitle = t('subtitle', {
    date: formatDateTime(result.createdAt, locale),
    network: result.netLabel === 'starlink_roaming' ? t('netStarlinkRoaming') : result.netLabel === 'test' ? t('netTestLabel') : t('netStarlinkVn'),
    server: result.nodeName,
    shareId: result.shareId,
    engine: result.engineVersion,
    calc: result.calcVersion,
  });

  const qoe = [];
  if (typeof m.browseMsMedian === 'number') {
    qoe.push({ title: t('browse'), value: `${formatSeconds(m.browseMsMedian, locale)} ${common('seconds')}`, note: t('browseNote') });
  }
  if (m.streamMaxLevel) {
    qoe.push({
      title: t('video'),
      value: m.streamMaxLevel,
      note: [
        t('videoNote', { stalls: m.streamStalls ?? 0 }),
        typeof m.streamStartupMs === 'number' ? t('videoStartup', { value: formatSeconds(m.streamStartupMs, locale) }) : null,
      ]
        .filter(Boolean)
        .join(' '),
    });
  }

  const notices = flagKeys(result.flags)
    .filter((key) => t.has(`flags.${key}`))
    .map((key) => t(`flags.${key}`));
  if (result.netLabel === 'test') notices.unshift(t('netTest'));
  if (result.netLabel === 'starlink_roaming') notices.unshift(t('netRoaming'));

  const info = [
    {
      key: t('infoLocation'),
      value: join([
        province ?? result.countryCode,
        locSourceLabel(result.locSource, t),
        typeof result.locAccuracyM === 'number' ? t('accuracy', { value: Math.round(result.locAccuracyM) }) : null,
      ]),
    },
    { key: t('infoDevice'), value: join([result.browser, result.os]) },
    { key: t('infoConnection'), value: connectionLabel(result.connectionType, t) ?? common('unknown') },
    { key: t('infoServer'), value: join([result.nodeName, result.nodeCity]) },
  ];

  return (
    <main className={`${pageContainer} flex animate-fade-up flex-col gap-10 py-10 md:py-14`}>
      <ResultHeader
        title={t('h1')}
        subtitle={subtitle}
        actions={
          <>
            <ResultExport result={result} subtitle={subtitle} info={info} notices={notices} />
            {owner ? <CompareFeature sessionId={owner} provinceName={province} variant="button" /> : null}
            <ShareFeature shareId={result.shareId} />
            {typeof result.threadId === 'number' ? (
              <Link href={`/discussions/${result.threadId}`} className={`${quietButton} order-last basis-full sm:order-none sm:basis-auto`}>
                <CommentIcon />
                {discussT('resultLink')}
              </Link>
            ) : owner && result.netLabel !== 'test' ? (
              <Suspense fallback={null}>
                <StartDiscussion
                  sessionId={owner}
                  shareId={result.shareId}
                  defaultTitle={discussT('titleDefault', {
                    place: province ?? result.countryCode ?? 'Starlink',
                    dl: formatNumber(m.dlMbpsSteady ?? m.dlMbpsMean, locale, 0),
                    ul: formatNumber(m.ulMbpsSteady ?? m.ulMbpsMean, locale, 0),
                  })}
                />
              </Suspense>
            ) : null}
            <AgainLink />
          </>
        }
      />
      <ResultMetricsPanel metrics={m} pop={result.pop ?? null} server={join([result.nodeName, result.nodeCity])} />
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-12">
        <div className="flex min-w-0 flex-col gap-10">
          <ResultTimeline series={result.series ?? null} />
          <NoticeList title={t('flagsH')} items={notices} />
          <InfoList title={t('infoH')} rows={info} />
          <QoeBlock items={qoe} />
        </div>
        <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-6">
          {owner ? <InsightsAside sessionId={owner} /> : null}
          {owner ? <CompareFeature sessionId={owner} provinceName={province} variant="summary" /> : null}
          {owner && result.allowHidePoint ? <HidePointToggle sessionId={owner} initialHidden={result.hidePoint === true} /> : null}
          {owner ? (
            <div>
              <DeleteButton sessionId={owner} />
            </div>
          ) : null}
          <img src="/illustrations/devices.svg" alt={t('devicesAlt')} loading="lazy" width={320} height={220} className="hidden h-auto w-full rounded-2xl lg:block" />
        </aside>
      </div>
    </main>
  );
}

export default async function ResultPage({ params }: PageProps) {
  const { locale, shareId } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('result');
  const measureT = await getTranslations('measure');
  const errorsT = await getTranslations('errors');
  const state = await loadShare(shareId, true);
  if (state.kind === 'missing') notFound();
  if (state.kind === 'unavailable') {
    return <PendingView title={t('h1')} body={errorsT('internal')} busy={false} linkLabel={measureT('openHistory')} />;
  }
  if (state.kind === 'pending') {
    return (
      <>
        {state.expired ? null : <PendingRefresher />}
        <PendingView
          title={t('pendingTitle')}
          body={state.expired ? t('expired') : t('pendingBody')}
          busy={!state.expired}
          linkLabel={measureT('openHistory')}
        />
      </>
    );
  }
  return <ResultBody result={state.result} locale={locale} />;
}
