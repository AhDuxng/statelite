import 'server-only';
import { cache } from 'react';
import type { AuthState } from '@statelite/api-client/types';
import { serverGet } from '@/lib/serverApi';

export const loadAdmin = cache(async () => {
  const account = (await serverGet<AuthState>('/v1/auth/me', { forwardCookie: true })).data?.account;
  return account?.isAdmin ? account : null;
});
