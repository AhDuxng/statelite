import { describe, expect, it } from 'vitest';
import { normalizeText, searchEntries, type SearchEntry } from '@/lib/search';

const entries: SearchEntry[] = [
  { k: 'province', nameVi: 'Hà Nội', nameEn: 'Hanoi', q: 'ha noi hanoi', lat: 21, lon: 105.8, slug: 'ha-noi' },
  { k: 'province', nameVi: 'Đà Nẵng', nameEn: 'Da Nang', q: 'da nang', lat: 16, lon: 108, slug: 'da-nang' },
  { k: 'country', nameVi: 'Nhật Bản', nameEn: 'Japan', q: 'nhat ban japan', lat: 36, lon: 138, iso2: 'JP' },
];

describe('search', () => {
  it('removes Vietnamese diacritics including đ', () => {
    expect(normalizeText('Đà Nẵng')).toBe('da nang');
    expect(normalizeText('  Hồ Chí  Minh ')).toBe('ho chi minh');
  });

  it('matches word prefixes without diacritics', () => {
    expect(searchEntries(entries, 'đà').map((e) => e.slug)).toEqual(['da-nang']);
    expect(searchEntries(entries, 'noi').map((e) => e.slug)).toEqual(['ha-noi']);
    expect(searchEntries(entries, 'jap').map((e) => e.iso2)).toEqual(['JP']);
    expect(searchEntries(entries, '')).toEqual([]);
  });
});
