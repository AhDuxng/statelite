import createMiddleware from 'next-intl/middleware';
import type { NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { buildCsp, nodeOriginList } from './lib/csp';

const intlMiddleware = createMiddleware(routing);

export default function proxy(request: NextRequest) {
  const response = intlMiddleware(request);
  response.headers.set(
    'Content-Security-Policy',
    buildCsp(nodeOriginList(process.env.NODE_ORIGINS), process.env.NODE_ENV === 'development'),
  );
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  return response;
}

export const config = {
  matcher: ['/((?!v1|internal|data|geo|tiles|_next|illustrations|favicon|.*\\..*).*)'],
};
