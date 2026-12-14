import type { Report, ReportRow } from '@statelite/api-client/types';
import type { ExportDoc } from '@/features/export/lib/exportDoc';

export interface ReportExportText {
  title: string;
  subtitle: string;
  footer: string;
  url: string;
  exportedAt: string;
  nationTitle: string;
  provincesTitle: string;
  trendTitle: string;
  nation: string;
  columns: { name: string; period: string; devices: string; dl: string; ul: string; rtt: string };
  chart: { title: string; y: string; dl: string; ul: string };
  rowName: (row: ReportRow) => string;
  number: (value: number | null | undefined, digits: number) => string;
}

const dlColor = '#39ACB6';
const ulColor = '#155E65';

export function buildReportExport(report: Report, text: ReportExportText): ExportDoc {
  const cells = (row: { nDevices: number; dlMbps?: number | null; ulMbps?: number | null; rttMs?: number | null }) => [
    text.number(row.nDevices, 0),
    text.number(row.dlMbps, 1),
    text.number(row.ulMbps, 1),
    text.number(row.rttMs, 0),
  ];
  const metricColumns = [text.columns.devices, text.columns.dl, text.columns.ul, text.columns.rtt];
  const provinces = [...report.provinces].sort((a, b) => (b.dlMbps ?? -1) - (a.dlMbps ?? -1));
  const trend = [...report.trend].sort((a, b) => a.period.localeCompare(b.period));
  const csvRow = (scope: string, code: string, name: string, period: string, row: Omit<ReportRow, 'code' | 'nameVi' | 'nameEn'>) => [
    scope,
    code,
    name,
    period,
    row.nDevices,
    row.nSessions ?? null,
    row.dlMbps ?? null,
    row.ulMbps ?? null,
    row.rttMs ?? null,
  ];
  return {
    fileBase: `statelite-report-${report.period}`,
    title: text.title,
    subtitle: text.subtitle,
    footer: text.footer,
    tables: [
      { title: text.nationTitle, columns: [text.columns.name, ...metricColumns], rows: [[text.nation, ...cells(report.national)]] },
      { title: text.provincesTitle, columns: [text.columns.name, ...metricColumns], rows: provinces.map((row) => [text.rowName(row), ...cells(row)]) },
      { title: text.trendTitle, columns: [text.columns.period, ...metricColumns], rows: trend.map((row) => [row.period, ...cells(row)]) },
    ],
    charts:
      trend.length > 1
        ? [
            {
              title: text.chart.title,
              xLabel: '',
              yLabel: text.chart.y,
              xRange: [trend[0]!.period, trend[trend.length - 1]!.period],
              series: [
                { label: text.chart.dl, color: dlColor, points: trend.map((row, i): [number, number | null] => [i, row.dlMbps ?? null]) },
                { label: text.chart.ul, color: ulColor, points: trend.map((row, i): [number, number | null] => [i, row.ulMbps ?? null]) },
              ],
            },
          ]
        : [],
    csv: {
      columns: ['scope', 'code', 'name', 'period', 'nDevices', 'nSessions', 'dlMbps', 'ulMbps', 'rttMs'],
      rows: [
        csvRow('national', report.national.code, text.nation, report.period, report.national),
        ...provinces.map((row) => csvRow('province', row.code, text.rowName(row), report.period, row)),
        ...trend.map((row) => csvRow('trend', report.national.code, text.nation, row.period, row)),
      ],
    },
    json: { exportedAt: text.exportedAt, source: text.url, calcVersion: report.calcVersion, report },
  };
}
