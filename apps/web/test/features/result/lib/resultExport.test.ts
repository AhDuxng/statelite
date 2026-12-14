import { describe, expect, it } from 'vitest';
import type { SessionResult } from '@statelite/api-client/types';
import { buildResultExport, type ResultExportText } from '@/features/result/lib/resultExport';

const result = {
  sessionId: 'secret',
  shareId: 'abc123',
  status: 'computed',
  createdAt: '2026-12-10T03:00:00Z',
  nodeId: 'sg1',
  nodeName: 'Singapore',
  mode: 'full',
  netLabel: 'starlink_vn',
  isFullTest: true,
  flags: ['few_streams'],
  isOwner: true,
  calcVersion: 4,
  engineVersion: '1.0.0',
  metrics: { dlMbpsSteady: 212.345, rttIdleMin: 31.2, lossIdlePct: 0.125, popRttMs: 9.5, streamMaxLevel: '1080p', ulMbpsSteady: null },
  series: { tMs: [0, 500, 1000], dlMbps: [100, null, 200], ulMbps: [null, null, null], rttMs: [30, 31, 32], phase: ['idle', 'download', 'download'] },
} as unknown as SessionResult;

const text: ResultExportText = {
  locale: 'en',
  title: 'Result',
  subtitle: 'sub',
  footer: 'foot',
  url: 'https://example.test/en/result/abc123',
  exportedAt: '2026-12-10T04:00:00Z',
  metricsTitle: 'Metrics',
  infoTitle: 'Info',
  noticesTitle: 'Notes',
  columns: { metric: 'Metric', value: 'Value', unit: 'Unit' },
  dash: '—',
  metricLabel: (key) => `label:${key}`,
  unitLabel: (unit) => (unit === 'count' || unit === 'text' ? '' : unit),
  info: [{ key: 'Server', value: 'Singapore' }],
  notices: ['Few streams'],
  throughputChart: { title: 'Throughput', x: 's', y: 'Mbit/s', dl: 'DL', ul: 'UL' },
  rttChart: { title: 'Latency', x: 's', y: 'ms', rtt: 'RTT' },
};

describe('buildResultExport', () => {
  const doc = buildResultExport(result, text);

  it('lists only measured metrics, formatted per unit', () => {
    expect(doc.tables[0]!.rows).toEqual([
      ['label:dlMbpsSteady', '212.3', 'Mbit/s'],
      ['label:rttIdleMin', '31.2', 'ms'],
      ['label:popRttMs', '9.5', 'ms'],
      ['label:lossIdlePct', '0.13', '%'],
      ['label:streamMaxLevel', '1080p', ''],
    ]);
    expect(doc.tables[2]!.rows).toEqual([['Few streams']]);
  });

  it('keeps raw numbers in the CSV and starts with session metadata', () => {
    expect(doc.csv.columns).toEqual(['key', 'metric', 'value', 'unit']);
    expect(doc.csv.rows[0]).toEqual(['shareId', 'shareId', 'abc123', '']);
    expect(doc.csv.rows).toContainEqual(['dlMbpsSteady', 'label:dlMbpsSteady', 212.345, 'Mbit/s']);
    expect(doc.csv.rows).toContainEqual(['flags', 'flags', 'few_streams', '']);
  });

  it('draws throughput and RTT from the series in seconds', () => {
    expect(doc.charts).toHaveLength(2);
    expect(doc.charts[0]!.series[0]!.points).toEqual([
      [0, 100],
      [0.5, null],
      [1, 200],
    ]);
    expect(doc.charts[1]!.series[0]!.points[2]).toEqual([1, 32]);
  });

  it('leaves the owner session id out of the JSON', () => {
    const json = doc.json as { result: Record<string, unknown>; source: string };
    expect(json.result.sessionId).toBeUndefined();
    expect(json.result.isOwner).toBeUndefined();
    expect(json.result.shareId).toBe('abc123');
    expect(json.source).toBe(text.url);
  });
});
