import 'server-only';
import { cache } from 'react';
import type { SessionResult } from '@statelite/api-client/types';
import { serverGet } from '@/lib/serverApi';

export interface SharePending {
  status: 'issued' | 'uploaded' | 'expired';
}

export type ShareState =
  | { kind: 'ready'; result: SessionResult }
  | { kind: 'pending'; expired: boolean }
  | { kind: 'missing' }
  | { kind: 'unavailable' };

const shareIdPattern = /^[A-Za-z0-9_-]{4,32}$/;

export const loadShare = cache(async (shareId: string, forwardCookie: boolean): Promise<ShareState> => {
  if (!shareIdPattern.test(shareId)) return { kind: 'missing' };
  const response = await serverGet<SessionResult | SharePending>(`/v1/share/${encodeURIComponent(shareId)}`, { forwardCookie });
  if (response.status === 404 || response.status === 410) return { kind: 'missing' };
  if (response.status === 202) return { kind: 'pending', expired: (response.data as SharePending | null)?.status === 'expired' };
  if (response.status === 200 && response.data && 'metrics' in response.data) return { kind: 'ready', result: response.data };
  return { kind: 'unavailable' };
});
