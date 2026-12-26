import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { cookies } from 'next/headers';
import { ChartsPanel } from '@/features/charts/ChartsPanel';
import { homeCountry, parseChartState } from '@/features/charts/lib/chartState';

const deviceCookie = 'sl_dev';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'charts' });
  return { title: t('h1'), description: t('lead') };
}

interface ChartsPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ChartsPage({ params, searchParams }: ChartsPageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const defaultScope = (await cookies()).has(deviceCookie) ? 'me' : homeCountry;
  return <ChartsPanel initial={parseChartState(await searchParams, defaultScope)} />;
}
