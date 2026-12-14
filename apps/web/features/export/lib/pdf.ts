import { jsPDF } from 'jspdf';
import type { ExportChart, ExportDoc } from './exportDoc';

const page = { width: 210, height: 297, margin: 16 };
const ink = '#0b1418';
const muted = '#56666c';
const line = '#e3eaec';

function base64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function loadFonts(pdf: jsPDF) {
  const fonts = [
    ['Roboto-Regular.ttf', 'normal'],
    ['Roboto-Bold.ttf', 'bold'],
  ] as const;
  for (const [file, style] of fonts) {
    const response = await fetch(`/fonts/${file}`);
    pdf.addFileToVFS(file, base64(await response.arrayBuffer()));
    pdf.addFont(file, 'Roboto', style);
  }
  pdf.setFont('Roboto', 'normal');
}

function niceMax(value: number): number {
  if (!(value > 0)) return 1;
  const raw = value / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * magnitude >= raw)! * magnitude;
  return step * 4;
}

function withFallbackGlyphs(doc: ExportDoc): ExportDoc {
  const clean = (text: string) => text.replace(/\u2192/g, '->');
  return {
    ...doc,
    title: clean(doc.title),
    subtitle: clean(doc.subtitle),
    footer: clean(doc.footer),
    tables: doc.tables.map((table) => ({ ...table, title: clean(table.title), columns: table.columns.map(clean), rows: table.rows.map((row) => row.map(clean)) })),
    charts: doc.charts.map((chart) => ({ ...chart, title: clean(chart.title), series: chart.series.map((series) => ({ ...series, label: clean(series.label) })) })),
  };
}

function ensureSpace(pdf: jsPDF, y: number, needed: number): number {
  if (y + needed <= page.height - page.margin - 8) return y;
  pdf.addPage();
  return page.margin;
}

function drawChart(pdf: jsPDF, chart: ExportChart, top: number): number {
  const height = 62;
  let y = ensureSpace(pdf, top, height + 14);
  const left = page.margin + 10;
  const right = page.width - page.margin;
  pdf.setFont('Roboto', 'bold').setFontSize(11).setTextColor(ink).text(chart.title, page.margin, y);
  pdf.setFont('Roboto', 'normal').setFontSize(7).setTextColor(muted).text(chart.yLabel, right, y, { align: 'right' });
  y += 5;
  const bottom = y + height;
  const points = chart.series.flatMap((series) => series.points);
  const xs = points.map(([x]) => x);
  const ys = points.flatMap(([, v]) => (v === null ? [] : [v]));
  if (xs.length === 0 || ys.length === 0) return y + 4;
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMax = niceMax(Math.max(...ys));
  const sx = (x: number) => left + ((x - xMin) / (xMax - xMin || 1)) * (right - left);
  const sy = (v: number) => bottom - (v / yMax) * height;
  pdf.setDrawColor(line).setLineWidth(0.2);
  pdf.setFont('Roboto', 'normal').setFontSize(7).setTextColor(muted);
  for (let i = 0; i <= 4; i++) {
    const v = (yMax / 4) * i;
    pdf.line(left, sy(v), right, sy(v));
    pdf.text(String(Number(v.toFixed(2))), left - 1.5, sy(v) + 1, { align: 'right' });
  }
  const [xFirst, xLast] = chart.xRange ?? [xMin.toFixed(0), `${xMax.toFixed(0)} ${chart.xLabel}`];
  pdf.text(xFirst, left, bottom + 4);
  pdf.text(xLast, right, bottom + 4, { align: 'right' });
  pdf.setLineWidth(0.5);
  let legendX = left;
  for (const series of chart.series) {
    pdf.setDrawColor(series.color);
    let previous: [number, number] | null = null;
    for (const [x, v] of series.points) {
      if (v === null) {
        previous = null;
        continue;
      }
      const point: [number, number] = [sx(x), sy(v)];
      if (previous) pdf.line(previous[0], previous[1], point[0], point[1]);
      previous = point;
    }
    pdf.line(legendX, bottom + 9, legendX + 6, bottom + 9);
    pdf.setTextColor(ink).text(series.label, legendX + 8, bottom + 10);
    legendX += 10 + pdf.getTextWidth(series.label) + 6;
  }
  return bottom + 16;
}

export async function renderPdf(source: ExportDoc): Promise<Blob> {
  const doc = withFallbackGlyphs(source);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  await loadFonts(pdf);
  pdf.setProperties({ title: doc.title, creator: 'Statelite' });
  let y = page.margin + 4;
  pdf.setFont('Roboto', 'bold').setFontSize(18).setTextColor(ink).text(doc.title, page.margin, y);
  y += 7;
  pdf.setFont('Roboto', 'normal').setFontSize(9).setTextColor(muted);
  const subtitle = pdf.splitTextToSize(doc.subtitle, page.width - 2 * page.margin) as string[];
  pdf.text(subtitle, page.margin, y);
  y += subtitle.length * 4 + 4;

  for (const table of doc.tables) {
    y = ensureSpace(pdf, y, 20);
    pdf.setFont('Roboto', 'bold').setFontSize(11).setTextColor(ink).text(table.title, page.margin, y);
    y += 5;
    const width = page.width - 2 * page.margin;
    const count = Math.max(table.columns.length, table.rows[0]?.length ?? 1);
    const first = count === 1 ? width : count > 2 ? width * 0.4 : width * 0.55;
    const rest = (width - first) / Math.max(count - 1, 1);
    const xs = Array.from({ length: count }, (_, i) => page.margin + (i === 0 ? 0 : first + rest * (i - 1)));
    if (table.columns.length > 0) {
      pdf.setFontSize(8).setTextColor(muted);
      table.columns.forEach((column, i) => pdf.text(column, xs[i]!, y));
      y += 2;
      pdf.setDrawColor(line).setLineWidth(0.2).line(page.margin, y, page.width - page.margin, y);
      y += 4;
    }
    pdf.setFont('Roboto', 'normal').setFontSize(9).setTextColor(ink);
    for (const row of table.rows) {
      const wrapped = row.map((cell, i) => pdf.splitTextToSize(cell, (i === 0 ? first : rest) - 2) as string[]);
      const lines = Math.max(...wrapped.map((cell) => cell.length));
      y = ensureSpace(pdf, y, lines * 4 + 2);
      wrapped.forEach((cell, i) => pdf.text(cell, xs[i]!, y));
      y += lines * 4 + 1.5;
    }
    y += 4;
  }
  for (const chart of doc.charts) y = drawChart(pdf, chart, y);

  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    pdf.setFont('Roboto', 'normal').setFontSize(7).setTextColor(muted);
    pdf.text(doc.footer, page.margin, page.height - 8);
    pdf.text(`${i}/${pages}`, page.width - page.margin, page.height - 8, { align: 'right' });
  }
  return pdf.output('blob');
}
