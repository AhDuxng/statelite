import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { loadReports, parseSort, ReportPage } from '@/features/reports/ReportPage';

interface PageProps {
  params: Promise<{ locale: string; period: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const periodPattern = /^\d{4}-\d{2}$/;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, period } = await params;
  const t = await getTranslations({ locale, namespace: 'reports' });
  return { title: `${t('h1')} - ${period}` };
}

export default async function ReportPeriodPage({ params, searchParams }: PageProps) {
  const { locale, period } = await params;
  setRequestLocale(locale);
  if (!periodPattern.test(period)) notFound();
  const { periods, report, official } = await loadReports(period);
  if (!report) notFound();
  return <ReportPage report={report} periods={periods} official={official} sort={parseSort((await searchParams).sort)} locale={locale} />;
}
