import { describe, expect, it } from 'vitest';
import type { Report } from '@statelite/api-client/types';
import { buildReportExport, type ReportExportText } from '@/features/reports/lib/reportExport';

const report: Report = {
  period: '2026-11',
  calcVersion: 4,
  national: { code: 'VN', nameVi: 'Việt Nam', nameEn: 'Vietnam', nDevices: 40, nSessions: 90, dlMbps: 180, ulMbps: 20, rttMs: 35 },
  provinces: [
    { code: 'HN', nameVi: 'Hà Nội', nameEn: 'Hanoi', nDevices: 10, dlMbps: 150, ulMbps: 18, rttMs: 33 },
    { code: 'DN', nameVi: 'Đà Nẵng', nameEn: 'Da Nang', nDevices: 6, dlMbps: 210, ulMbps: null, rttMs: 38 },
  ],
  trend: [
    { period: '2026-11', nDevices: 40, dlMbps: 180, ulMbps: 20, rttMs: 35 },
    { period: '2026-10', nDevices: 30, dlMbps: 170, ulMbps: 19, rttMs: 36 },
  ],
};

const text: ReportExportText = {
  title: 'Report',
  subtitle: 'sub',
  footer: 'foot',
  url: 'https://example.test/vi/reports/2026-11',
  exportedAt: '2026-12-10T04:00:00Z',
  nationTitle: 'National',
  provincesTitle: 'Provinces',
  trendTitle: 'Trend',
  nation: 'Cả nước',
  columns: { name: 'Province', period: 'Period', devices: 'Devices', dl: 'DL', ul: 'UL', rtt: 'RTT' },
  chart: { title: 'Trend', y: 'Mbit/s', dl: 'DL', ul: 'UL' },
  rowName: (row) => row.nameVi,
  number: (value, digits) => (value === null || value === undefined ? '-' : value.toFixed(digits)),
};

describe('buildReportExport', () => {
  const doc = buildReportExport(report, text);

  it('ranks provinces by download and orders the trend by period', () => {
    expect(doc.tables[1]!.rows.map((row) => row[0])).toEqual(['Đà Nẵng', 'Hà Nội']);
    expect(doc.tables[1]!.rows[0]).toEqual(['Đà Nẵng', '6', '210.0', '-', '38']);
    expect(doc.tables[2]!.rows.map((row) => row[0])).toEqual(['2026-10', '2026-11']);
    expect(doc.charts[0]!.xRange).toEqual(['2026-10', '2026-11']);
  });

  it('writes one flat CSV with a scope column', () => {
    expect(doc.csv.rows[0]).toEqual(['national', 'VN', 'Cả nước', '2026-11', 40, 90, 180, 20, 35]);
    expect(doc.csv.rows[1]).toEqual(['province', 'DN', 'Đà Nẵng', '2026-11', 6, null, 210, null, 38]);
    expect(doc.csv.rows.filter((row) => row[0] === 'trend')).toHaveLength(2);
  });
});
