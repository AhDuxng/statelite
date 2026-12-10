'use client';

import { useQuery } from '@tanstack/react-query';
import { provincesQuery } from '@/features/map/hooks/useMapData';
import { provinceAt } from '../lib/provinceAt';
import { provinceOptions } from '../lib/provinceOptions';

export function usePinProvince(lat: number, lon: number, locale: string) {
  const provinces = useQuery(provincesQuery);
  const data = provinces.data;
  return {
    loaded: data !== undefined,
    province: data ? provinceAt(data, lon, lat) : null,
    options: data ? provinceOptions(data, locale) : [],
  };
}
