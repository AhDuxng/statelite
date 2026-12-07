'use client';

import { useQuery } from '@tanstack/react-query';
import type { Usage } from '@statelite/api-client/types';
import { fetchJson } from '@/lib/apiClient';

export function currentMonth(): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' }).formatToParts(
    new Date(),
  );
  const year = parts.find((part) => part.type === 'year')?.value ?? '1970';
  const month = parts.find((part) => part.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

export function useDataUsage(enabled: boolean) {
  return useQuery({
    queryKey: ['usage', currentMonth()],
    queryFn: () => fetchJson<Usage>(`/v1/me/usage?month=${currentMonth()}`),
    enabled,
    staleTime: 30_000,
  });
}
