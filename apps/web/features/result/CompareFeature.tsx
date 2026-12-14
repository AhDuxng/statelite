'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { Compare } from '@statelite/api-client/types';
import { outlineButton } from '@/components/ui/buttonStyles';
import { useSpeedUnit } from '@/features/settings/hooks/useSpeedUnit';
import { formatMs, formatNumber, formatSpeed } from '@/lib/format';
import { CompareBars, type CompareBar } from './components/CompareBars';
import { CompareDialog, type CompareMetric, type CompareScope } from './components/CompareDialog';
import { CompareSummary } from './components/CompareSummary';
import { useCompare } from './hooks/useCompare';
import { groupLabelKey } from './lib/resultView';

interface CompareFeatureProps {
  sessionId: string;
  provinceName: string | null;
  variant: 'button' | 'summary';
}

function useBars(data: Compare | undefined): CompareBar[] {
  const t = useTranslations('compare');
  const common = useTranslations('common');
  const locale = useLocale();
  const { unit } = useSpeedUnit();
  if (!data) return [];
  const format = (value: number) => (data.metric === 'rtt' ? `${formatMs(value, locale)} ${common('ms')}` : `${formatSpeed(value, unit, locale)} ${unit === 'mbit' ? common('mbps') : common('mBps')}`);
  const bars: CompareBar[] = [];
  if (data.value !== null) {
    bars.push({ key: 'this', label: t('thisTest'), value: data.value, valueText: format(data.value), meta: null, highlight: true });
  }
  for (const group of data.groups) {
    bars.push({
      key: group.key,
      label: t(groupLabelKey(group.key)),
      value: group.median,
      valueText: format(group.median),
      meta: t('basis', { count: group.nDevices, days: data.windowDays }),
      highlight: false,
    });
  }
  if (data.monthMax) {
    bars.push({
      key: 'record',
      label: t('record'),
      value: data.monthMax.value,
      valueText: format(data.monthMax.value),
      meta: t('recordSessions', { count: data.monthMax.nSessions }),
      highlight: false,
    });
  }
  return bars;
}

export function CompareFeature({ sessionId, provinceName, variant }: CompareFeatureProps) {
  const t = useTranslations('compare');
  const resultT = useTranslations('result');
  const common = useTranslations('common');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<CompareMetric>('dl');
  const [scope, setScope] = useState<CompareScope>(provinceName ? 'province' : 'vn');
  const summary = useCompare(variant === 'summary' ? sessionId : null, 'dl', provinceName ? 'province' : 'vn');
  const detail = useCompare(open ? sessionId : null, metric, scope);
  const summaryBars = useBars(summary.data);
  const detailBars = useBars(detail.data);

  const dialog = (
    <CompareDialog
      open={open}
      onOpenChange={setOpen}
      labels={{
        title: t('h1'),
        close: common('close'),
        metricAria: t('metricAria'),
        scopeAria: t('scopeAria'),
        tabDl: t('tabDl'),
        tabUl: t('tabUl'),
        tabRtt: t('tabRtt'),
        scopeProvince: t('scopeProvince'),
        scopeNation: t('scopeNation'),
        note: t('note'),
      }}
      metric={metric}
      scope={scope}
      onMetricChange={setMetric}
      onScopeChange={setScope}
      basis={detail.data ? t('basis', { count: detail.data.nDevices, days: detail.data.windowDays }) : null}
      fallback={detail.data && detail.data.scope === 'province' && detail.data.scopeUsed === 'vn' ? t('fallback') : null}
      record={null}
      statusText={
        detail.isPending ? common('loading') : detail.isError ? t('error') : detailBars.length === 0 ? resultT('compareNotEnough') : null
      }
      bars={<CompareBars bars={detailBars} />}
    />
  );

  if (variant === 'button') {
    return (
      <>
        <button type="button" onClick={() => setOpen(true)} className={outlineButton}>
          {resultT('compare')}
        </button>
        {dialog}
      </>
    );
  }

  const data = summary.data;
  const place =
    data?.scopeUsed === 'province' && provinceName
      ? provinceName
      : data?.scopeUsed === 'country' && data.countryCode && data.countryCode !== 'VN'
        ? (new Intl.DisplayNames([locale], { type: 'region' }).of(data.countryCode) ?? data.countryCode)
        : resultT('compareNation');
  const note =
    data && typeof data.percentile === 'number' ? resultT('compareNote', { pct: formatNumber(data.percentile, locale, 0), place }) : null;
  return (
    <>
      <CompareSummary
        title={resultT('compareH', { place })}
        note={note}
        emptyText={summary.isPending ? common('loading') : summary.isError ? t('error') : summaryBars.length === 0 ? resultT('compareNotEnough') : null}
        bars={<CompareBars bars={summaryBars} />}
        moreLabel={resultT('compare')}
        onMore={() => setOpen(true)}
      />
      {dialog}
    </>
  );
}
