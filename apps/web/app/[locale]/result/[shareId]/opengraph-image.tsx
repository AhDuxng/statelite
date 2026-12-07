import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { getTranslations } from 'next-intl/server';
import { loadShare } from '@/features/result/loadShare';
import { provinceName } from '@/features/result/lib/resultView';
import { formatDate, formatMs, formatSpeed } from '@/lib/format';

export const runtime = 'nodejs';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

async function font(name: string): Promise<ArrayBuffer> {
  const buffer = await readFile(join(process.cwd(), 'assets/og', name));
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
}

async function loadFonts() {
  const [robotoLight, robotoLightVi, roboto, robotoVi, montserrat, montserratVi] = await Promise.all([
    font('roboto-latin-300-normal.woff'),
    font('roboto-vietnamese-300-normal.woff'),
    font('roboto-latin-400-normal.woff'),
    font('roboto-vietnamese-400-normal.woff'),
    font('montserrat-latin-700-normal.woff'),
    font('montserrat-vietnamese-700-normal.woff'),
  ]);
  return [
    { name: 'Roboto', data: robotoLight, weight: 300 as const, style: 'normal' as const },
    { name: 'Roboto', data: robotoLightVi, weight: 300 as const, style: 'normal' as const },
    { name: 'Roboto', data: roboto, weight: 400 as const, style: 'normal' as const },
    { name: 'Roboto', data: robotoVi, weight: 400 as const, style: 'normal' as const },
    { name: 'Montserrat', data: montserrat, weight: 700 as const, style: 'normal' as const },
    { name: 'Montserrat', data: montserratVi, weight: 700 as const, style: 'normal' as const },
  ];
}

function Metric({ label, value, unit, accent }: { label: string; value: string; unit: string; accent: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
      <div style={{ fontSize: 26, color: '#D3E9EC' }}>{label}</div>
      <div style={{ fontSize: 88, fontWeight: 300, lineHeight: 1.05, color: accent ? '#A9E0E5' : '#FFFFFF' }}>{value}</div>
      <div style={{ fontSize: 24, color: '#D3E9EC' }}>{unit}</div>
    </div>
  );
}

export default async function OpenGraphImage({ params }: { params: Promise<{ locale: string; shareId: string }> }) {
  const { locale, shareId } = await params;
  const t = await getTranslations({ locale, namespace: 'og' });
  const common = await getTranslations({ locale, namespace: 'common' });
  const meta = await getTranslations({ locale, namespace: 'meta' });
  const state = await loadShare(shareId, false);
  const result = state.kind === 'ready' ? state.result : null;
  const metrics = result?.metrics;
  const footer = result
    ? [t('server', { name: result.nodeName }), provinceName(result, locale)].filter(Boolean).join(' · ')
    : meta('description');

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#155E65',
          color: '#FFFFFF',
          fontFamily: 'Roboto',
          padding: '64px 72px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <svg width="40" height="40" viewBox="0 0 28 28" fill="none">
            <circle cx="14" cy="14" r="4" fill="#39ACB6" />
            <path d="M3 18c4-9 17-13 22-8" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <span style={{ fontFamily: 'Montserrat', fontWeight: 700, fontSize: 28, letterSpacing: '0.12em' }}>{meta('siteName').toUpperCase()}</span>
        </div>
        <div style={{ display: 'flex', gap: 48 }}>
          <Metric label={t('dl')} value={formatSpeed(metrics?.dlMbpsSteady ?? metrics?.dlMbpsMean, 'mbit', locale)} unit={common('mbps')} accent />
          <Metric label={t('ul')} value={formatSpeed(metrics?.ulMbpsSteady ?? metrics?.ulMbpsMean, 'mbit', locale)} unit={common('mbps')} accent={false} />
          <Metric label={t('rtt')} value={formatMs(metrics?.rttIdleMin ?? metrics?.rttIdleP50, locale)} unit={common('ms')} accent={false} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 24, color: '#D3E9EC' }}>
          <span>{footer}</span>
          <span>{result ? formatDate(result.createdAt, locale) : ''}</span>
        </div>
      </div>
    ),
    { ...size, fonts: await loadFonts() },
  );
}
