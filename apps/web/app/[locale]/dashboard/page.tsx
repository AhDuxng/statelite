import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { DashboardPanel } from '@/features/dashboard/DashboardPanel';
import { parseTrendMetric, parseWindow } from '@/features/dashboard/lib/dashboardStats';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'dashboard' });
  return { title: t('metaTitle') };
}

export default async function DashboardPage({ params, searchParams }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  return <DashboardPanel initialWindow={parseWindow(query.w)} initialMetric={parseTrendMetric(query.m)} />;
}
