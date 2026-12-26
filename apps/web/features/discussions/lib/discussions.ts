import type { Author, ThreadLabel } from '@statelite/api-client/types';

export const threadLabels: readonly ThreadLabel[] = [
  'slow_speed',
  'high_latency',
  'dropouts',
  'obstruction',
  'weather',
  'setup',
  'question',
  'research',
];

export const maxLabels = 4;

export function isThreadLabel(value: unknown): value is ThreadLabel {
  return typeof value === 'string' && (threadLabels as readonly string[]).includes(value);
}

export type ThreadStatusFilter = 'open' | 'closed' | 'all';
export type ThreadSort = 'new' | 'old' | 'active' | 'comments';

export interface ThreadQuery {
  status: ThreadStatusFilter;
  label: ThreadLabel | null;
  province: string | null;
  q: string;
  sort: ThreadSort;
  page: number;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseThreadQuery(raw: Record<string, string | string[] | undefined>): ThreadQuery {
  const status = first(raw.status);
  const sort = first(raw.sort);
  const label = first(raw.label);
  const province = first(raw.province);
  const page = Number.parseInt(first(raw.page) ?? '1', 10);
  return {
    status: status === 'closed' || status === 'all' ? status : 'open',
    label: isThreadLabel(label) ? label : null,
    province: province && /^[A-Za-z0-9-]{1,16}$/.test(province) ? province : null,
    q: (first(raw.q) ?? '').trim().slice(0, 100),
    sort: sort === 'old' || sort === 'active' || sort === 'comments' ? sort : 'new',
    page: Number.isFinite(page) && page > 0 && page <= 10000 ? page : 1,
  };
}

export function threadQueryString(query: ThreadQuery, change: Partial<ThreadQuery> = {}, withPage = true): string {
  const next = { ...query, page: 1, ...change };
  const params = new URLSearchParams();
  if (next.status !== 'open') params.set('status', next.status);
  if (next.label) params.set('label', next.label);
  if (next.province) params.set('province', next.province);
  if (next.q) params.set('q', next.q);
  if (next.sort !== 'new') params.set('sort', next.sort);
  if (withPage && next.page > 1) params.set('page', String(next.page));
  const text = params.toString();
  return text ? `?${text}` : '';
}

export interface AuthorLabels {
  anonymous: string;
  deleted: string;
  member: string;
  you: string;
}

export function authorName(author: Author, mine: boolean, labels: AuthorLabels): string {
  const name = author.deleted ? labels.deleted : author.anonymous ? labels.anonymous : (author.email ?? labels.member);
  return mine ? `${name} (${labels.you})` : name;
}

export function formatRelative(iso: string, locale: string, now: number = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const format = new Intl.RelativeTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', { numeric: 'auto' });
  const abs = Math.abs(seconds);
  if (abs < 60) return format.format(seconds, 'second');
  if (abs < 3600) return format.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return format.format(Math.round(seconds / 3600), 'hour');
  if (abs < 86400 * 30) return format.format(Math.round(seconds / 86400), 'day');
  if (abs < 86400 * 365) return format.format(Math.round(seconds / (86400 * 30)), 'month');
  return format.format(Math.round(seconds / (86400 * 365)), 'year');
}
