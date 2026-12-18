'use client';

import { useMutation } from '@tanstack/react-query';
import type { ThreadLabel } from '@statelite/api-client/types';
import { apiClient, errorCode } from '@/lib/apiClient';
import { ApiFailure } from '@/features/account/hooks/useAccount';

export interface ThreadInput {
  title: string;
  body: string;
  labels: ThreadLabel[];
  anonymous: boolean;
}

export interface ThreadPatchInput {
  title?: string;
  body?: string;
  labels?: ThreadLabel[];
  anonymous?: boolean;
  status?: 'open' | 'closed';
  locked?: boolean;
  hidden?: boolean;
}

function check(response: Response, error: unknown): void {
  if (!response.ok) throw new ApiFailure(errorCode(error));
}

export function useCreateThread() {
  return useMutation({
    mutationFn: async (input: ThreadInput & { sessionId: string }) => {
      const { data, error, response } = await apiClient.POST('/v1/threads', { body: input });
      check(response, error);
      return data?.id ?? 0;
    },
  });
}

export function useUpdateThread() {
  return useMutation({
    mutationFn: async ({ id, patch }: { id: number; patch: ThreadPatchInput }) => {
      const { error, response } = await apiClient.PATCH('/v1/threads/{id}', { params: { path: { id } }, body: patch });
      check(response, error);
    },
  });
}

export function useDeleteThread() {
  return useMutation({
    mutationFn: async (id: number) => {
      const { error, response } = await apiClient.DELETE('/v1/threads/{id}', { params: { path: { id } } });
      check(response, error);
    },
  });
}

export function useCreateComment() {
  return useMutation({
    mutationFn: async ({ threadId, body, anonymous }: { threadId: number; body: string; anonymous: boolean }) => {
      const { error, response } = await apiClient.POST('/v1/threads/{id}/comments', {
        params: { path: { id: threadId } },
        body: { body, anonymous },
      });
      check(response, error);
    },
  });
}

export function useUpdateComment() {
  return useMutation({
    mutationFn: async ({ id, patch }: { id: number; patch: { body?: string; anonymous?: boolean; hidden?: boolean } }) => {
      const { error, response } = await apiClient.PATCH('/v1/comments/{id}', { params: { path: { id } }, body: patch });
      check(response, error);
    },
  });
}

export function useDeleteComment() {
  return useMutation({
    mutationFn: async (id: number) => {
      const { error, response } = await apiClient.DELETE('/v1/comments/{id}', { params: { path: { id } } });
      check(response, error);
    },
  });
}

export function useReport() {
  return useMutation({
    mutationFn: async (input: { threadId?: number; commentId?: number; reason: string }) => {
      const { error, response } = await apiClient.POST('/v1/abuse-reports', { body: input });
      check(response, error);
    },
  });
}
