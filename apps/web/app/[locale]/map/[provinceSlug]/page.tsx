import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { MapFaq } from '@/features/map/MapFaq';
import { MapPanel } from '@/features/map/MapPanel';
import { readProvinces } from '@/lib/snapshotFile';

interface PageProps {
  params: Promise<{ locale: string; provinceSlug: string }>;
}

async function findProvince(slug: string) {
  const provinces = await readProvinces();
  return provinces?.features.find((feature) => feature.properties.slug === slug)?.properties ?? null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, provinceSlug } = await params;
  const t = await getTranslations({ locale, namespace: 'meta' });
  const province = await findProvince(provinceSlug);
  if (!province) return { title: t('defaultTitle') };
  const name = locale === 'vi' ? province.nameVi : province.nameEn;
  return { title: { absolute: t('provinceTitle', { name }) }, description: t('provinceDescription', { name }) };
}

export default async function ProvincePage({ params }: PageProps) {
  const { locale, provinceSlug } = await params;
  setRequestLocale(locale);
  const province = await findProvince(provinceSlug);
  if (!province) notFound();
  const name = locale === 'vi' ? province.nameVi : province.nameEn;
  return (
    <>
      <MapPanel title={name} initialCountry="VN" initialProvinceCode={province.code} initialFocus={province.bbox} />
      <MapFaq />
    </>
  );
}
