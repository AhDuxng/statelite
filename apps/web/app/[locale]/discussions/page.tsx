import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { DiscussionsPage } from '@/features/discussions/DiscussionsPage';
import { parseThreadQuery } from '@/features/discussions/lib/discussions';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'discussions' });
  return { title: { absolute: t('metaTitle') }, description: t('metaDescription') };
}

export default async function Page({ params, searchParams }: PageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <DiscussionsPage query={parseThreadQuery(await searchParams)} locale={locale} />;
}
