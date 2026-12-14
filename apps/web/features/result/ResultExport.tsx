'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { SessionResult } from '@statelite/api-client/types';
import { ExportMenu, type ExportMenuItem } from '@/features/export/components/ExportMenu';
import { exportDoc, type ExportFormat } from '@/features/export/lib/exportDoc';
import { formatDateTime } from '@/lib/format';
import { buildResultExport, type MetricUnit } from './lib/resultExport';

interface ResultExportProps {
  result: SessionResult;
  subtitle: string;
  info: { key: string; value: string }[];
  notices: string[];
}

export function ResultExport({ result, subtitle, info, notices }: ResultExportProps) {
  const t = useTranslations('export');
  const resultT = useTranslations('result');
  const common = useTranslations('common');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unitLabel = (unit: MetricUnit) => (unit === 'count' || unit === 'text' ? '' : unit);

  const run = async (format: ExportFormat) => {
    setBusy(true);
    setError(null);
    try {
      const url = `${window.location.origin}/${locale}/result/${result.shareId}`;
      const exportedAt = new Date().toISOString();
      const doc = buildResultExport(result, {
        locale,
        title: resultT('h1'),
        subtitle,
        url,
        exportedAt,
        footer: t('footer', { url, calc: result.calcVersion, time: formatDateTime(exportedAt, locale) }),
        metricsTitle: t('metricsH'),
        infoTitle: t('infoH'),
        noticesTitle: t('noticesH'),
        columns: { metric: t('colMetric'), value: t('colValue'), unit: t('colUnit') },
        dash: common('dash'),
        metricLabel: (key) => t(`metrics.${key}`),
        unitLabel,
        info,
        notices,
        throughputChart: { title: t('throughputH'), x: t('axisSeconds'), y: common('mbps'), dl: resultT('dl'), ul: resultT('ul') },
        rttChart: { title: t('rttH'), x: t('axisSeconds'), y: common('ms'), rtt: t('rtt') },
      });
      await exportDoc(doc, format);
    } catch {
      setError(t('failed'));
    } finally {
      setBusy(false);
    }
  };

  const items: ExportMenuItem[] = [
    { key: 'pdf', label: t('pdf'), onSelect: () => void run('pdf') },
    { key: 'csv', label: t('csv'), onSelect: () => void run('csv') },
    { key: 'json', label: t('json'), onSelect: () => void run('json') },
  ];
  if (result.isOwner && result.sessionId) {
    items.push({ key: 'samples', label: t('samples'), href: `/v1/sessions/${result.sessionId}/samples.csv` });
  }
  return <ExportMenu label={t('label')} items={items} busy={busy} error={error} />;
}
