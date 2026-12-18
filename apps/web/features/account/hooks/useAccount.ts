'use client';

import { useSyncExternalStore } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AuthState } from '@statelite/api-client/types';
import { apiClient, errorCode } from '@/lib/apiClient';

export const accountKey = ['account'] as const;

const noSubscribe = () => () => undefined;

// False on the server and during hydration, so account-dependent markup matches the server HTML.
export function useHydrated(): boolean {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

export class ApiFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export function useAccount() {
  return useQuery({
    queryKey: accountKey,
    queryFn: async (): Promise<AuthState> => {
      const { data, error } = await apiClient.GET('/v1/auth/me');
      if (error || !data) throw new ApiFailure(errorCode(error));
      return data;
    },
    staleTime: 60_000,
  });
}

// Signs in by email alone; the API serves it only on a local http origin with AUTH_DEV_LOGIN set.
export function useDevLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (email: string) => {
      const { error, response } = await apiClient.POST('/v1/auth/dev-login', { body: { email } });
      if (!response.ok) throw new ApiFailure(errorCode(error));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountKey }),
  });
}

export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await apiClient.POST('/v1/auth/logout');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountKey }),
  });
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { response } = await apiClient.DELETE('/v1/auth/me');
      if (!response.ok) throw new ApiFailure('internal');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountKey }),
  });
}

export function googleStartUrl(returnTo: string): string {
  return `/v1/auth/google/start?returnTo=${encodeURIComponent(returnTo)}`;
}
