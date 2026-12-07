import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { MapFaq } from '@/features/map/MapFaq';
import { MapPanel } from '@/features/map/MapPanel';
import { readCountries } from '@/lib/snapshotFile';

interface PageProps {
  params: Promise<{ locale: string; iso2: string }>;
}

async function findCountry(iso2: string) {
  if (!/^[a-zA-Z]{2}$/.test(iso2)) return null;
  const list = await readCountries();
  return list?.countries.find((country) => country.iso2 === iso2.toUpperCase()) ?? null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, iso2 } = await params;
  const t = await getTranslations({ locale, namespace: 'meta' });
  const country = await findCountry(iso2);
  if (!country) return { title: t('defaultTitle') };
  return { title: { absolute: t('countryTitle', { name: locale === 'vi' ? country.nameVi : country.nameEn }) } };
}

export default async function CountryPage({ params }: PageProps) {
  const { locale, iso2 } = await params;
  setRequestLocale(locale);
  const country = await findCountry(iso2);
  if (!country) notFound();
  return (
    <>
      <MapPanel
        title={locale === 'vi' ? country.nameVi : country.nameEn}
        initialCountry={country.iso2}
        initialProvinceCode={null}
        initialFocus={country.bbox}
      />
      <MapFaq />
    </>
  );
}
