export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SearchEntry {
  k: 'country' | 'province' | 'city';
  nameVi: string;
  nameEn: string;
  q: string;
  lat: number;
  lon: number;
  bbox?: [number, number, number, number];
  iso2?: string;
  slug?: string;
}

const kindRank: Record<SearchEntry['k'], number> = { province: 0, country: 1, city: 2 };

export function searchEntries(entries: SearchEntry[], query: string, limit = 8): SearchEntry[] {
  const needle = normalizeText(query);
  if (needle.length === 0) return [];
  const matches = entries.filter((entry) => {
    const haystack = entry.q || normalizeText(`${entry.nameVi} ${entry.nameEn}`);
    return ` ${haystack}`.includes(` ${needle}`);
  });
  matches.sort((a, b) => kindRank[a.k] - kindRank[b.k] || a.nameVi.localeCompare(b.nameVi));
  return matches.slice(0, limit);
}
