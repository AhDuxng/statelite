import type { Compare, SessionResult } from '@statelite/api-client/types';
import { camelKey } from '@/lib/camelKey';

export function provinceName(result: Pick<SessionResult, 'provinceNameVi' | 'provinceNameEn'>, locale: string): string | null {
  return (locale === 'vi' ? result.provinceNameVi : result.provinceNameEn ?? result.provinceNameVi) ?? null;
}

export function flagKeys(flags: string[]): string[] {
  return flags.map(camelKey);
}

export function groupLabelKey(key: Compare['groups'][number]['key']): string {
  return camelKey(key);
}
