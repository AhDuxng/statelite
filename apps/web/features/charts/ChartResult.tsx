'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { Charts } from '@statelite/api-client/types';
import { Disclosure } from '@/components/ui/Disclosure';
import { linkButton } from '@/components/ui/buttonStyles';
import { Link } from '@/i18n/navigation';
import { formatDateTime } from '@/lib/format';
import { BoxFigure } from './BoxFigure';
import { ChartTable } from './ChartTable';
import { DistributionFigure } from './DistributionFigure';
import { HourFigure } from './HourFigure';
import { PeriodFigure } from './PeriodFigure';
import { TestsFigure } from './TestsFigure';
import { useChartFormat } from './hooks/useChartFormat';
import type { ChartKind } from './lib/chartState';

const minTimePoints = 2;

export function ChartResult({ kind, data, stale }: { kind: ChartKind; data: Charts; stale: boolean }) {
  const t = useTranslations('charts');
  const locale = useLocale();
  const format = useChartFormat(data.metric);
  const own = data.scope === 'me';
  const place = own ? t('scopeMe') : ((locale === 'vi' ? data.nameVi : data.nameEn) ?? data.scope);
  const { distribution, lastTest } = data;
  const view = `${data.scope}-${data.metric}-${data.period}`;
  const few = own ? null : data.nSessions < data.minTests ? 'few' : data.nDevices < data.minDevices ? 'fewDevices' : null;
  const OverTime = own ? TestsFigure : PeriodFigure;

  if (!distribution) {
    return own ? null : (
      <div className="flex flex-col items-start gap-2 rounded-2xl border border-line bg-panel/50 p-6 md:p-8">
        <p className="m-0 text-[17px] text-text2">{t(data.nSessionsAll > 0 ? 'emptyPeriod' : 'emptyArea', { place })}</p>
        <Link href="/" className={linkButton}>
          {t('emptyCta')}
        </Link>
      </div>
    );
  }

  const overTime =
    (own ? data.tests : data.timeline).length < minTimePoints ? (
      <p className="m-0 text-[15px] text-text2">{t(own ? 'needTwoTests' : 'needTwoDays')}</p>
    ) : (
      <OverTime key={view} data={data} distribution={distribution} />
    );

  return (
    <section aria-labelledby="chart-title" aria-busy={stale} className={`flex min-w-0 flex-col gap-5 transition-opacity duration-150 ${stale ? 'opacity-60' : ''}`}>
      <div className="flex flex-col gap-1">
        <h2 id="chart-title" className="m-0 text-[20px] font-medium text-deep">
          {t('title', { metric: t(`metrics.${data.metric}`), place })}
        </h2>
        <p className="num m-0 text-[14px] text-text3">
          {own ? t('count', { count: data.nSessions }) : t('countDevices', { count: data.nSessions, devices: data.nDevices })}
          {few ? ` - ${t(few)}` : ''}
        </p>
      </div>

      {kind === 'hist' || kind === 'cdf' ? <DistributionFigure key={`${kind}-${view}`} kind={kind} metric={data.metric} distribution={distribution} reference={data.reference} of={own ? 'tests' : 'devices'} /> : null}
      {kind === 'time' ? overTime : null}
      {kind === 'hour' ? <HourFigure key={view} data={data} distribution={distribution} /> : null}
      {kind === 'box' ? <BoxFigure data={data} /> : null}

      <div className="flex flex-col gap-1">
        <Disclosure label={t('tableLabel')}>
          <ChartTable kind={kind} data={data} />
        </Disclosure>
        <Disclosure label={t('howLabel')}>
          <p className="m-0">{t(own ? 'howOwn' : 'howArea')}</p>
          {distribution.medianLo !== null && distribution.medianHi !== null ? (
            <p className="m-0">{t('interval', { from: format.value(distribution.medianLo), to: format.value(distribution.medianHi), unit: format.unit })}</p>
          ) : null}
          {distribution.openEnded ? <p className="m-0">{t('howOpenEnded')}</p> : null}
          <p className="m-0">{t('howColor')}</p>
          <p className="m-0">{t('howTime')}</p>
        </Disclosure>
      </div>

      {lastTest && (kind === 'hist' || kind === 'cdf') ? (
        <section className="flex min-w-0 flex-col gap-4 border-t border-line pt-6">
          <div className="flex flex-col gap-1">
            <h3 className="m-0 text-[18px] font-medium text-deep">{t('lastTitle')}</h3>
            <p className="num m-0 text-[14px] text-text3">
              {t('lastNote', { count: lastTest.distribution.n })} -{' '}
              <Link href={`/result/${lastTest.shareId}`} className="underline underline-offset-4">
                {formatDateTime(lastTest.createdAt, locale)}
              </Link>
            </p>
          </div>
          <DistributionFigure key={`last-${kind}-${lastTest.shareId}-${data.metric}`} kind={kind} metric={data.metric} distribution={lastTest.distribution} reference={null} of="probes" />
        </section>
      ) : null}
    </section>
  );
}
