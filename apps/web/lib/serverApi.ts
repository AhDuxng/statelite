import 'server-only';
import { headers } from 'next/headers';

export interface ServerResponse<T> {
  status: number;
  data: T | null;
}

function baseUrl(): string {
  return process.env.API_INTERNAL_URL ?? 'http://localhost:8080';
}

export async function serverGet<T>(path: string, options: { forwardCookie?: boolean } = {}): Promise<ServerResponse<T>> {
  const requestHeaders: Record<string, string> = { accept: 'application/json' };
  if (options.forwardCookie) {
    const incoming = await headers();
    const cookie = incoming.get('cookie');
    if (cookie) requestHeaders.cookie = cookie;
  }
  try {
    const response = await fetch(`${baseUrl()}${path}`, {
      headers: requestHeaders,
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok && response.status !== 202) return { status: response.status, data: null };
    return { status: response.status, data: (await response.json()) as T };
  } catch {
    return { status: 503, data: null };
  }
}
