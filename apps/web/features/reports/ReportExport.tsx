'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { Report } from '@statelite/api-client/types';
import { ExportMenu } from '@/features/export/components/ExportMenu';
import { exportDoc, type ExportFormat } from '@/features/export/lib/exportDoc';
import { formatDateTime, formatNumber } from '@/lib/format';
import { buildReportExport } from './lib/reportExport';

export function ReportExport({ report }: { report: Report }) {
  const t = useTranslations('reports');
  const exportT = useTranslations('export');
  const common = useTranslations('common');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (format: ExportFormat) => {
    setBusy(true);
    setError(null);
    try {
      const url = `${window.location.origin}/${locale}/reports/${report.period}`;
      const exportedAt = new Date().toISOString();
      const doc = buildReportExport(report, {
        title: `${t('h1')} - ${report.period}`,
        subtitle: `${t('periodLine', { period: report.period, count: report.national.nDevices })} - calc ${report.calcVersion}. ${t('rankNote')}`,
        footer: exportT('footer', { url, calc: report.calcVersion, time: formatDateTime(exportedAt, locale) }),
        url,
        exportedAt,
        nationTitle: t('keyAria'),
        provincesTitle: t('rankH'),
        trendTitle: t('trendH'),
        nation: t('nation'),
        columns: {
          name: t('colProv'),
          period: t('periodAria'),
          devices: t('colDev'),
          dl: `${t('colDl')} (${common('mbps')})`,
          ul: `${t('colUl')} (${common('mbps')})`,
          rtt: `${t('colRtt')} (${common('ms')})`,
        },
        chart: { title: t('trendH'), y: common('mbps'), dl: t('colDl'), ul: t('colUl') },
        rowName: (row) => (locale === 'vi' ? row.nameVi : row.nameEn),
        number: (value, digits) => (value === null || value === undefined ? common('dash') : formatNumber(value, locale, digits)),
      });
      await exportDoc(doc, format);
    } catch {
      setError(exportT('failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ExportMenu
      label={exportT('label')}
      busy={busy}
      error={error}
      items={[
        { key: 'pdf', label: exportT('pdf'), onSelect: () => void run('pdf') },
        { key: 'csv', label: exportT('csv'), onSelect: () => void run('csv') },
        { key: 'json', label: exportT('json'), onSelect: () => void run('json') },
      ]}
    />
  );
}
