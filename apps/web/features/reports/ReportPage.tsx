import { getTranslations } from 'next-intl/server';
import type { Report, ReportList, ReportRow } from '@statelite/api-client/types';
import { formatMs, formatNumber, formatSpeed } from '@/lib/format';
import { serverGet } from '@/lib/serverApi';
import { ReportView } from './components/ReportView';
import { ReportExport } from './ReportExport';
import { ReportTrend } from './ReportTrend';

export type ReportSort = 'dl' | 'ul' | 'rtt';

export function parseSort(value: string | string[] | undefined): ReportSort {
  return value === 'ul' || value === 'rtt' ? value : 'dl';
}

const sortField = { dl: 'dlMbps', ul: 'ulMbps', rtt: 'rttMs' } as const;

export function sortRows(rows: ReportRow[], sort: ReportSort): ReportRow[] {
  const key = sortField[sort];
  return rows
    .filter((row) => typeof row[key] === 'number')
    .sort((a, b) => (sort === 'rtt' ? (a[key] ?? 0) - (b[key] ?? 0) : (b[key] ?? 0) - (a[key] ?? 0)));
}

export async function loadReports(period: string | null) {
  const list = await serverGet<ReportList>('/v1/reports');
  const periods = list.data?.periods ?? [];
  const chosen = period ?? periods[0]?.period ?? null;
  if (!chosen) return { periods, report: null, status: list.status };
  const report = await serverGet<Report>(`/v1/reports/${encodeURIComponent(chosen)}`);
  return { periods, report: report.data, status: report.status };
}

export async function ReportPage({ report, periods, sort, locale }: { report: Report; periods: ReportList['periods']; sort: ReportSort; locale: string }) {
  const t = await getTranslations('reports');
  const common = await getTranslations('common');
  const speed = (value: number | null | undefined) => formatSpeed(value, 'mbit', locale);
  const name = (row: ReportRow) => (locale === 'vi' ? row.nameVi : row.nameEn);
  const base = `/reports/${report.period}`;
  const tabLabel = (key: ReportSort) => (key === 'dl' ? t('tabDl') : key === 'ul' ? t('tabUl') : t('tabRtt'));
  const sorted = sortRows(report.provinces, sort);
  return (
    <ReportView
      labels={{
        h1: t('h1'),
        periodAria: t('periodAria'),
        keyAria: t('keyAria'),
        rankH: t('rankH'),
        metricAria: t('metricAria'),
        colProv: t('colProv'),
        colDev: t('colDev'),
        colDl: `${t('colDl')} (${common('mbps')})`,
        colUl: `${t('colUl')} (${common('mbps')})`,
        colRtt: `${t('colRtt')} (${common('ms')})`,
        rankNote: t('rankNote'),
        trendH: t('trendH'),
        archiveH: t('archiveH'),
        noProvinces: t('noProvinces'),
      }}
      periodLine={t('periodLine', { period: report.period, count: report.national.nDevices })}
      periods={periods.map((item) => ({ period: item.period, href: `/reports/${item.period}`, current: item.period === report.period }))}
      keyMetrics={[
        { label: t('keyDl'), value: speed(report.national.dlMbps), unit: common('mbps'), active: sort === 'dl' },
        { label: t('keyUl'), value: speed(report.national.ulMbps), unit: common('mbps'), active: sort === 'ul' },
        { label: t('keyRtt'), value: formatMs(report.national.rttMs, locale), unit: common('ms'), active: sort === 'rtt' },
        {
          label: t('keyDevices'),
          value: formatNumber(report.national.nDevices, locale, 0),
          unit: report.national.nSessions != null ? common('sessions', { count: report.national.nSessions }) : '',
          active: false,
        },
      ]}
      sortTabs={(['dl', 'ul', 'rtt'] as const).map((key) => ({
        key,
        label: tabLabel(key),
        href: `${base}?sort=${key}`,
        current: key === sort,
      }))}
      sortKey={sort}
      sortedBy={t('sortedBy', { metric: tabLabel(sort).toLowerCase() })}
      rows={sorted.map((row) => ({
        code: row.code,
        name: name(row),
        devices: formatNumber(row.nDevices, locale, 0),
        dl: speed(row.dlMbps),
        ul: speed(row.ulMbps),
        rtt: formatMs(row.rttMs, locale),
      }))}
      trend={<ReportTrend trend={report.trend} metric={sort} metricLabel={tabLabel(sort)} />}
      actions={<ReportExport report={report} />}
      illustration={<img src="/illustrations/constellation.svg" alt="" loading="lazy" width={320} height={200} className="h-auto w-full rounded-2xl" />}
    />
  );
}
