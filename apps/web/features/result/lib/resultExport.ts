import type { Metrics, SessionResult } from '@statelite/api-client/types';
import type { ExportChart, ExportDoc } from '@/features/export/lib/exportDoc';

export type MetricUnit = 'Mbit/s' | 'ms' | '%' | 'MB' | 'count' | 'text';

export const exportMetrics: [keyof Metrics, MetricUnit][] = [
  ['dlMbpsSteady', 'Mbit/s'],
  ['dlMbpsMean', 'Mbit/s'],
  ['dlMbpsP10', 'Mbit/s'],
  ['dlMbpsP90', 'Mbit/s'],
  ['ulMbpsSteady', 'Mbit/s'],
  ['ulMbpsMean', 'Mbit/s'],
  ['ulMbpsP10', 'Mbit/s'],
  ['ulMbpsP90', 'Mbit/s'],
  ['rttIdleMin', 'ms'],
  ['rttIdleP50', 'ms'],
  ['rttIdleP95', 'ms'],
  ['rttDlP50', 'ms'],
  ['rttDlP95', 'ms'],
  ['rttDlMean', 'ms'],
  ['rttUlP50', 'ms'],
  ['rttUlP95', 'ms'],
  ['rttUlMean', 'ms'],
  ['rttDlIncrease', 'ms'],
  ['rttUlIncrease', 'ms'],
  ['bufferDelayPctDl', '%'],
  ['bufferDelayPctUl', '%'],
  ['jitterMs', 'ms'],
  ['pdvMs', 'ms'],
  ['popRttMs', 'ms'],
  ['accessRttMs', 'ms'],
  ['lossIdlePct', '%'],
  ['lossDlPct', '%'],
  ['lossUlPct', '%'],
  ['lossDownPct', '%'],
  ['lossUpPct', '%'],
  ['probeLossPct', '%'],
  ['tcpEfficiencyPctDl', '%'],
  ['dlStreamsUsed', 'count'],
  ['ulStreamsUsed', 'count'],
  ['browseMsMedian', 'ms'],
  ['streamStartupMs', 'ms'],
  ['streamStalls', 'count'],
  ['streamStallMs', 'ms'],
  ['streamMaxLevel', 'text'],
  ['dataUsedMb', 'MB'],
];

const unitDigits: Record<MetricUnit, number> = { 'Mbit/s': 1, ms: 1, '%': 2, MB: 1, count: 0, text: 0 };

export interface ResultExportText {
  locale: string;
  title: string;
  subtitle: string;
  footer: string;
  url: string;
  exportedAt: string;
  metricsTitle: string;
  infoTitle: string;
  columns: { metric: string; value: string; unit: string };
  dash: string;
  metricLabel: (key: keyof Metrics) => string;
  unitLabel: (unit: MetricUnit) => string;
  info: { key: string; value: string }[];
  notices: string[];
  noticesTitle: string;
  throughputChart: { title: string; x: string; y: string; dl: string; ul: string };
  rttChart: { title: string; x: string; y: string; rtt: string };
}

const dlColor = '#39ACB6';
const ulColor = '#155E65';
const rttColor = '#B5651D';

function formatValue(value: unknown, unit: MetricUnit, locale: string, dash: string): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const digits = unitDigits[unit];
    return value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  if (typeof value === 'string' && value !== '') return value;
  if (typeof value === 'boolean') return String(value);
  return dash;
}

function csvValue(value: unknown): string | number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' || typeof value === 'boolean') return String(value);
  return null;
}

function charts(result: SessionResult, text: ResultExportText): ExportChart[] {
  const series = result.series;
  if (!series || series.tMs.length === 0) return [];
  const x = series.tMs.map((ms) => ms / 1000);
  const points = (values: (number | null)[]): [number, number | null][] => x.map((t, i) => [t, values[i] ?? null]);
  return [
    {
      title: text.throughputChart.title,
      xLabel: text.throughputChart.x,
      yLabel: text.throughputChart.y,
      series: [
        { label: text.throughputChart.dl, color: dlColor, points: points(series.dlMbps) },
        { label: text.throughputChart.ul, color: ulColor, points: points(series.ulMbps) },
      ],
    },
    {
      title: text.rttChart.title,
      xLabel: text.rttChart.x,
      yLabel: text.rttChart.y,
      series: [{ label: text.rttChart.rtt, color: rttColor, points: points(series.rttMs) }],
    },
  ];
}

function shareable(result: SessionResult): Omit<SessionResult, 'sessionId' | 'isOwner'> {
  const copy: Partial<SessionResult> = { ...result };
  delete copy.sessionId;
  delete copy.isOwner;
  return copy as Omit<SessionResult, 'sessionId' | 'isOwner'>;
}

export function buildResultExport(result: SessionResult, text: ResultExportText): ExportDoc {
  const metrics = result.metrics as Record<string, unknown>;
  const present = exportMetrics.filter(([key]) => metrics[key] !== null && metrics[key] !== undefined);
  const meta: [string, string | number | null][] = [
    ['shareId', result.shareId],
    ['createdAt', result.createdAt],
    ['nodeId', result.nodeId],
    ['mode', result.mode],
    ['netLabel', result.netLabel],
    ['countryCode', result.countryCode ?? null],
    ['provinceCode', result.provinceCode ?? null],
    ['calcVersion', result.calcVersion],
    ['engineVersion', result.engineVersion],
    ['flags', result.flags.join(' ')],
  ];
  const tables = [
    {
      title: text.metricsTitle,
      columns: [text.columns.metric, text.columns.value, text.columns.unit],
      rows: present.map(([key, unit]) => [text.metricLabel(key), formatValue(metrics[key], unit, text.locale, text.dash), text.unitLabel(unit)]),
    },
    { title: text.infoTitle, columns: [text.columns.metric, text.columns.value], rows: text.info.map((row) => [row.key, row.value]) },
  ];
  if (text.notices.length > 0) {
    tables.push({ title: text.noticesTitle, columns: [], rows: text.notices.map((notice) => [notice]) });
  }
  return {
    fileBase: `statelite-${result.shareId}`,
    title: text.title,
    subtitle: text.subtitle,
    footer: text.footer,
    tables,
    charts: charts(result, text),
    csv: {
      columns: ['key', 'metric', 'value', 'unit'],
      rows: [
        ...meta.map(([key, value]): (string | number | null)[] => [key, key, value, '']),
        ...present.map(([key, unit]): (string | number | null)[] => [key, text.metricLabel(key), csvValue(metrics[key]), unit === 'text' || unit === 'count' ? '' : unit]),
      ],
    },
    json: { exportedAt: text.exportedAt, source: text.url, result: shareable(result) },
  };
}
