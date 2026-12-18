import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { loadThread, ThreadDetailPage } from '@/features/discussions/ThreadDetailPage';

interface PageProps {
  params: Promise<{ locale: string; id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: 'discussions' });
  const response = await loadThread(id);
  const thread = response?.data?.thread;
  if (!thread) return { title: t('h1') };
  return { title: thread.title, robots: thread.hidden ? { index: false } : undefined };
}

export default async function Page({ params }: PageProps) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <ThreadDetailPage id={id} locale={locale} />;
}
