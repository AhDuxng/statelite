import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ProsePage } from '@/components/content/ProsePage';
import { loadReports, parseSort, ReportPage } from '@/features/reports/ReportPage';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'reports' });
  return { title: t('h1') };
}

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('reports');
  const { periods, report, official } = await loadReports(null);
  if (!report) {
    return (
      <ProsePage title={t('h1')}>
        <p className="m-0 text-text2">{t('empty')}</p>
      </ProsePage>
    );
  }
  return <ReportPage report={report} periods={periods} official={official} sort={parseSort((await searchParams).sort)} locale={locale} />;
}
