export type ExportFormat = 'csv' | 'json' | 'pdf';

export interface ExportTable {
  title: string;
  columns: string[];
  rows: string[][];
}

export interface ExportChartSeries {
  label: string;
  color: string;
  points: [number, number | null][];
}

export interface ExportChart {
  title: string;
  xLabel: string;
  yLabel: string;
  xRange?: [string, string];
  series: ExportChartSeries[];
}

export interface ExportDoc {
  fileBase: string;
  title: string;
  subtitle: string;
  footer: string;
  tables: ExportTable[];
  charts: ExportChart[];
  csv: { columns: string[]; rows: (string | number | null)[][] };
  json: unknown;
}

const csvFormulaStart = /^[=+\-@\t\r]/;

// Stored metrics are PostgreSQL real (float32): digits past the 7th significant one are noise.
function csvNumber(value: number): string {
  if (!Number.isFinite(value)) return '';
  return Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(7)));
}

function csvCell(value: string | number | null): string {
  if (value === null) return '';
  if (typeof value === 'number') return csvNumber(value);
  const safe = csvFormulaStart.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(columns: string[], rows: (string | number | null)[][]): string {
  return '﻿' + [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function toJson(value: unknown): string {
  return JSON.stringify(value, null, 2) + '\n';
}

export function saveBlob(fileName: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportDoc(doc: ExportDoc, format: ExportFormat) {
  if (format === 'csv') {
    saveBlob(`${doc.fileBase}.csv`, new Blob([toCsv(doc.csv.columns, doc.csv.rows)], { type: 'text/csv;charset=utf-8' }));
  } else if (format === 'json') {
    saveBlob(`${doc.fileBase}.json`, new Blob([toJson(doc.json)], { type: 'application/json' }));
  } else {
    const { renderPdf } = await import('./pdf');
    saveBlob(`${doc.fileBase}.pdf`, await renderPdf(doc));
  }
}
