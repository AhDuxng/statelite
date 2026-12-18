'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { Metrics } from '@statelite/api-client/types';
import { useSpeedUnit } from '@/features/settings/hooks/useSpeedUnit';
import { LatencyPath } from '@/components/charts/LatencyPath';
import { formatMs, formatNumber, formatSpeed } from '@/lib/format';
import { latencyShares, popCity } from '@/lib/latencyPath';
import { KeyValueTable } from './components/KeyValueTable';
import { PrimaryMetrics } from './components/PrimaryMetrics';

export function ResultMetricsPanel({ metrics, pop, server }: { metrics: Metrics; pop: string | null; server: string }) {
  const t = useTranslations('result');
  const pathT = useTranslations('latencyPath');
  const common = useTranslations('common');
  const locale = useLocale();
  const { unit } = useSpeedUnit();
  const unitLabel = unit === 'mbit' ? common('mbps') : common('mBps');
  const speed = (value: number | null | undefined) => formatSpeed(value, unit, locale);
  const pair = (a: number | null | undefined, b: number | null | undefined) =>
    unit === 'mbit' ? t('pairMbps', { a: speed(a), b: speed(b) }) : t('pairMBps', { a: speed(a), b: speed(b) });
  const ms = (value: number | null | undefined) => (value === null || value === undefined ? common('dash') : t('valueMs', { value: formatMs(value, locale) }));
  const pct = (value: number | null | undefined) => (value === null || value === undefined ? common('dash') : formatNumber(value, locale, 1));
  const hasLoss = metrics.lossIdlePct != null || metrics.lossDlPct != null || metrics.lossUlPct != null;
  const access = metrics.accessRttMs;
  const ground = metrics.popRttMs;
  const city = popCity(pop);
  const popSub = [pop, city ? pathT(`popCities.${city}`) : null].filter(Boolean).join(' - ') || pathT('popSub');
  const shares = access != null && ground != null ? latencyShares(access, ground) : null;
  const path =
    access != null && ground != null && shares ? (
      <LatencyPath
        title={pathT('h')}
        lead={pathT('resultLead')}
        stops={[
          { label: pathT('device'), sub: pathT('deviceSub') },
          { label: pathT('pop'), sub: popSub },
          { label: pathT('server'), sub: server },
        ]}
        segments={[
          { label: pathT('access'), sub: pathT('accessSub'), value: formatMs(access, locale), share: shares[0] },
          { label: pathT('ground'), sub: pathT('groundSub'), value: formatMs(ground, locale), share: shares[1] },
        ]}
        total={{ label: pathT('total'), value: formatMs(access + ground, locale) }}
        unit={common('ms')}
        note={pathT('note')}
      />
    ) : null;
  return (
    <>
      <PrimaryMetrics
        ariaLabel={t('primaryAria')}
        items={[
          { label: t('dl'), value: speed(metrics.dlMbpsSteady ?? metrics.dlMbpsMean), unit: unitLabel },
          { label: t('ul'), value: speed(metrics.ulMbpsSteady ?? metrics.ulMbpsMean), unit: unitLabel },
          { label: t('rttIdle'), value: formatMs(metrics.rttIdleMin ?? metrics.rttIdleP50, locale), unit: t('minRtt') },
          {
            label: t('rttLoaded'),
            value: formatMs(metrics.rttDlP50, locale),
            secondary: formatMs(metrics.rttUlP50, locale),
            unit: t('dlul'),
          },
        ]}
      />
      {path}
      <KeyValueTable
        title={t('quality')}
        keyHeader={t('colMetric')}
        valueHeader={t('colValue')}
        rows={[
          { key: t('rowDl'), value: pair(metrics.dlMbpsSteady ?? metrics.dlMbpsMean, metrics.dlMbpsP90) },
          { key: t('rowUl'), value: pair(metrics.ulMbpsSteady ?? metrics.ulMbpsMean, metrics.ulMbpsP90) },
          { key: t('rowJitter'), value: ms(metrics.jitterMs) },
          { key: t('rowPdv'), value: ms(metrics.pdvMs), note: metrics.pdvMs != null ? t('pdvNote') : undefined },
          {
            key: t('rowLoss'),
            value: hasLoss
              ? t('lossTriple', { idle: pct(metrics.lossIdlePct), dl: pct(metrics.lossDlPct), ul: pct(metrics.lossUlPct) })
              : common('dash'),
          },
          {
            key: t('rowLossDirection'),
            value:
              metrics.lossDownPct != null
                ? t('lossPair', { down: pct(metrics.lossDownPct), up: pct(metrics.lossUpPct) })
                : common('dash'),
          },
        ]}
      />
    </>
  );
}
