import { getTranslations } from 'next-intl/server';
import type { Report, ReportList, ReportRow, StarlinkMetrics } from '@statelite/api-client/types';
import { formatDate, formatMs, formatNumber, formatSpeed } from '@/lib/format';
import { serverGet } from '@/lib/serverApi';
import { OfficialMetrics } from './components/OfficialMetrics';
import { ReportView } from './components/ReportView';
import { ReportExport } from './ReportExport';
import { ReportTrend } from './ReportTrend';

export type ReportSort = 'dl' | 'ul' | 'rtt';
export type OfficialFigures = NonNullable<StarlinkMetrics['latest']>;

const starlinkMapUrl = 'https://www.starlink.com/map';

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
  if (!chosen) return { periods, report: null, official: null, status: list.status };
  const [report, starlink] = await Promise.all([
    serverGet<Report>(`/v1/reports/${encodeURIComponent(chosen)}`),
    serverGet<StarlinkMetrics>('/v1/starlink-metrics'),
  ]);
  const official = chosen === periods[0]?.period ? (starlink.data?.latest ?? null) : null;
  return { periods, report: report.data, official, status: report.status };
}

interface ReportPageProps {
  report: Report;
  periods: ReportList['periods'];
  official: OfficialFigures | null;
  sort: ReportSort;
  locale: string;
}

export async function ReportPage({ report, periods, official, sort, locale }: ReportPageProps) {
  const t = await getTranslations('reports');
  const common = await getTranslations('common');
  const speed = (value: number | null | undefined) => formatSpeed(value, 'mbit', locale);
  const span = (range: OfficialFigures['latencyMs'], format: (value: number) => string) =>
    t('officialRange', { low: format(Math.min(range.p20, range.p80)), high: format(Math.max(range.p20, range.p80)) });
  const ms = (value: number | null | undefined) => formatMs(value, locale);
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
      rows={sorted.map((row) => ({
        code: row.code,
        name: name(row),
        devices: formatNumber(row.nDevices, locale, 0),
        dl: speed(row.dlMbps),
        ul: speed(row.ulMbps),
        rtt: formatMs(row.rttMs, locale),
      }))}
      official={
        official ? (
          <OfficialMetrics
            labels={{
              title: t('officialH'),
              published: t('officialPublished', { date: formatDate(official.publishedAt, locale) }),
              colMetric: t('officialColMetric'),
              colMeasured: t('officialColMeasured'),
              colMedian: t('officialColMedian'),
              colRange: t('officialColRange'),
              caveat: t('officialCaveat'),
              noteLabel: t('officialNoteLabel'),
              note: t('officialNote'),
              source: t('officialSource'),
            }}
            sourceHref={starlinkMapUrl}
            rows={[
              {
                label: `${t('tabDl')} (${common('mbps')})`,
                measured: speed(report.national.dlMbps),
                median: speed(official.downloadMbps.p50),
                range: span(official.downloadMbps, speed),
              },
              {
                label: `${t('tabUl')} (${common('mbps')})`,
                measured: speed(report.national.ulMbps),
                median: speed(official.uploadMbps.p50),
                range: span(official.uploadMbps, speed),
              },
              {
                label: `${t('tabRtt')} (${common('ms')})`,
                measured: ms(report.national.rttMs),
                median: ms(official.latencyMs.p50),
                range: span(official.latencyMs, ms),
              },
            ]}
          />
        ) : null
      }
      trend={report.trend.length > 1 ? <ReportTrend trend={report.trend} metric={sort} metricLabel={tabLabel(sort)} /> : null}
      actions={<ReportExport report={report} />}
    />
  );
}
