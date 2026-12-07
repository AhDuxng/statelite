import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { MapFaq } from '@/features/map/MapFaq';
import { MapPanel } from '@/features/map/MapPanel';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'map' });
  return { title: t('h1'), description: t('lead') };
}

export default async function MapPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <>
      <MapPanel title={null} initialCountry="VN" initialProvinceCode={null} initialFocus={null} />
      <MapFaq />
    </>
  );
}
