import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ContactSection } from '@/components/content/ContactSection';
import { ProsePage } from '@/components/content/ProsePage';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'about' });
  return { title: t('h1') };
}

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('about');
  return (
    <ProsePage title={t('h1')}>
      <img src="/illustrations/constellation.svg" alt="" loading="lazy" width={360} height={220} className="h-auto w-full max-w-[360px]" />
      <div className="flex flex-col gap-4 text-[17px] leading-[1.6] text-text2">
        <p className="m-0">{t('p1')}</p>
        <p className="m-0">{t('p2')}</p>
        <p className="m-0">{t('p3')}</p>
      </div>
      <ContactSection />
    </ProsePage>
  );
}
