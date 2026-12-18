import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ProsePage, ProseSection } from '@/components/content/ProsePage';
import { primaryButton } from '@/components/ui/buttonStyles';
import { Link } from '@/i18n/navigation';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'guide' });
  return { title: t('h1'), description: t('lead') };
}

export default async function GuidePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('guide');
  return (
    <ProsePage title={t('h1')} lead={t('lead')}>
      <img src="/illustrations/devices.svg" alt={t('imgAlt')} loading="lazy" width={360} height={240} className="h-auto w-full max-w-[360px]" />
      {(['1', '2', '3', '4', '5', '6'] as const).map((n) => (
        <ProseSection key={n} title={t(`s${n}h`)}>
          <p className="m-0">{t(`s${n}`)}</p>
        </ProseSection>
      ))}
      <Link href="/" className={`${primaryButton} self-start`}>
        {t('cta')}
      </Link>
    </ProsePage>
  );
}
