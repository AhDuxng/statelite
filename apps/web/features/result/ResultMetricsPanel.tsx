'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { Metrics } from '@statelite/api-client/types';
import { useSpeedUnit } from '@/features/settings/hooks/useSpeedUnit';
import { LatencyPath } from '@/components/charts/LatencyPath';
import { Disclosure } from '@/components/ui/Disclosure';
import { formatMs, formatNumber, formatSpeed } from '@/lib/format';
import { latencyShares, popCity } from '@/lib/latencyPath';
import { DownloadLimit } from './components/DownloadLimit';
import { LossDirection } from './components/LossDirection';
import { QualityTable } from './components/QualityTable';

export function ResultMetricsPanel({ metrics, pop, server }: { metrics: Metrics; pop: string | null; server: string }) {
  const t = useTranslations('result');
  const pathT = useTranslations('latencyPath');
  const common = useTranslations('common');
  const locale = useLocale();
  const { unit } = useSpeedUnit();
  const unitLabel = unit === 'mbit' ? common('mbps') : common('mBps');
  const speed = (value: number | null | undefined) => formatSpeed(value, unit, locale);
  const ms = (value: number | null | undefined) => formatMs(value, locale);
  const pct = (value: number | null | undefined) => (value == null ? common('dash') : formatNumber(value, locale, 1));
  const share = (value: number) => `${formatNumber(value, locale, 0)}%`;
  const access = metrics.accessRttMs;
  const ground = metrics.popRttMs;
  const city = popCity(pop);
  const popSub = [pop, city ? pathT(`popCities.${city}`) : null].filter(Boolean).join(' - ') || pathT('popSub');
  const shares = access != null && ground != null ? latencyShares(access, ground) : null;
  const network = metrics.dlLimitNetworkPct;
  const receiver = metrics.dlLimitReceiverPct ?? 0;
  const sender = metrics.dlLimitSenderPct ?? 0;
  return (
    <>
      {access != null && ground != null && shares ? (
        <LatencyPath
          title={pathT('h')}
          lead={pathT('resultLead')}
          stops={[
            { label: pathT('device'), sub: pathT('deviceSub') },
            { label: pathT('pop'), sub: popSub },
            { label: pathT('server'), sub: server },
          ]}
          segments={[
            { label: pathT('access'), sub: pathT('accessSub'), value: ms(access), share: shares[0] },
            { label: pathT('ground'), sub: pathT('groundSub'), value: ms(ground), share: shares[1] },
          ]}
          total={{ label: pathT('total'), value: ms(access + ground) }}
          unit={common('ms')}
          noteLabel={pathT('noteLabel')}
          note={pathT('note')}
        />
      ) : null}
      <div className="flex flex-col gap-6">
        <QualityTable
          title={t('quality')}
          columns={{ metric: t('colMetric'), idle: t('colIdle'), dl: t('colDownloading'), ul: t('colUploading') }}
          rows={[
            { label: t('rowLatency'), idle: ms(metrics.rttIdleP50), dl: ms(metrics.rttDlP50), ul: ms(metrics.rttUlP50) },
            { label: t('rowLoss'), idle: pct(metrics.lossIdlePct), dl: pct(metrics.lossDlPct), ul: pct(metrics.lossUlPct) },
            { label: t('rowP90', { unit: unitLabel }), idle: '', dl: speed(metrics.dlMbpsP90), ul: speed(metrics.ulMbpsP90) },
            { label: t('rowJitter'), idle: ms(metrics.jitterMs), dl: '', ul: '' },
            { label: t('rowPdv'), idle: ms(metrics.pdvMs), dl: '', ul: '' },
          ]}
        />
        <div className="grid items-start gap-x-12 gap-y-6 md:grid-cols-2">
          {network != null ? (
            <DownloadLimit
              title={t('dlLimitH')}
              shares={[
                { label: t('limitNetwork'), share: network, valueText: share(network) },
                { label: t('limitReceiver'), share: receiver, valueText: share(receiver) },
                { label: t('limitSender'), share: sender, valueText: share(sender) },
              ]}
            />
          ) : null}
          {metrics.lossDownPct != null ? (
            <LossDirection
              title={t('lossDirectionH')}
              items={[
                { label: t('lossDown'), value: `${pct(metrics.lossDownPct)}%` },
                { label: t('lossUp'), value: `${pct(metrics.lossUpPct)}%` },
              ]}
            />
          ) : null}
        </div>
        <Disclosure label={t('explainH')}>
          <p className="m-0">{t('medianNote')}</p>
          {metrics.lossIdlePct != null ? <p className="m-0">{t('lossNote')}</p> : null}
          <p className="m-0">{t('p90Note')}</p>
          <p className="m-0">{t('jitterNote')}</p>
          <p className="m-0">{t('pdvNote')}</p>
          {network != null ? <p className="m-0">{t('dlLimitNote')}</p> : null}
          {metrics.lossDownPct != null ? <p className="m-0">{t('lossDirectionNote')}</p> : null}
        </Disclosure>
      </div>
    </>
  );
}
