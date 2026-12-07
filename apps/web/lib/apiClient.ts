import createClient from 'openapi-fetch';
import type { paths } from '@statelite/api-client/schema';
import type { ApiError } from '@statelite/api-client/types';

export const apiClient = createClient<paths>({ baseUrl: '', credentials: 'same-origin' });

export function errorCode(error: unknown): string {
  const code = (error as ApiError | undefined)?.error?.code;
  return typeof code === 'string' ? code : 'internal';
}

export async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${url} ${response.status}`);
  return (await response.json()) as T;
}
