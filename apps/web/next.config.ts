import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const devApiUrl = process.env.DEV_API_URL;
const devDataUrl = process.env.DEV_DATA_URL;
const devBasemapUrl = process.env.DEV_BASEMAP_URL;

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  images: { unoptimized: true },
  transpilePackages: ['@statelite/engine', '@statelite/api-client'],
  outputFileTracingIncludes: {
    '/[locale]/result/[shareId]/opengraph-image': ['./assets/og/**'],
  },
  async rewrites() {
    const rules = [];
    if (devApiUrl) rules.push({ source: '/v1/:path*', destination: `${devApiUrl}/v1/:path*` });
    if (devDataUrl) rules.push({ source: '/data/:path*', destination: `${devDataUrl}/:path*` });
    if (devBasemapUrl) rules.push({ source: '/basemap/:path*', destination: `${devBasemapUrl}/:path*` });
    return rules;
  },
};

export default withNextIntl(nextConfig);
