import type { ProvinceCollection } from '@/lib/snapshot';

export interface ProvinceOption {
  code: string;
  name: string;
}

export function provinceOptions(collection: ProvinceCollection, locale: string): ProvinceOption[] {
  return collection.features
    .map((feature) => ({ code: feature.properties.code, name: locale === 'vi' ? feature.properties.nameVi : feature.properties.nameEn }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}
