export type SpeedUnit = 'mbit' | 'mbyte';

export function convertSpeed(mbps: number, unit: SpeedUnit): number {
  return unit === 'mbyte' ? mbps / 8 : mbps;
}

export function speedDigits(value: number): number {
  if (value >= 100) return 0;
  if (value >= 10) return 1;
  return 2;
}

export function formatNumber(value: number | null | undefined, locale: string, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  return new Intl.NumberFormat(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);
}

export function formatSpeed(mbps: number | null | undefined, unit: SpeedUnit, locale: string): string {
  if (mbps === null || mbps === undefined || !Number.isFinite(mbps)) return '-';
  const value = convertSpeed(mbps, unit);
  return formatNumber(value, locale, speedDigits(value));
}

export function formatMs(ms: number | null | undefined, locale: string): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '-';
  return formatNumber(ms, locale, ms >= 100 ? 0 : 1);
}

export function formatSeconds(ms: number | null | undefined, locale: string): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '-';
  return formatNumber(ms / 1000, locale, 1);
}

export function formatDataSize(mb: number | null | undefined, locale: string): { value: string; unit: 'MB' | 'GB' } {
  if (mb === null || mb === undefined || !Number.isFinite(mb)) return { value: '-', unit: 'MB' };
  if (mb >= 1000) return { value: formatNumber(mb / 1000, locale, 2), unit: 'GB' };
  return { value: formatNumber(mb, locale, 0), unit: 'MB' };
}

export function formatDateTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function formatDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso));
}

export function formatDayMonth(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(iso));
}

// vi-VN writes "tháng 12, 2025"; both languages use the short 12/2025.
export function formatMonthYear(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', month: '2-digit', year: 'numeric' }).format(new Date(iso));
}

export function formatTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}
