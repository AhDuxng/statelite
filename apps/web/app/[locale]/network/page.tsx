import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ProsePage } from '@/components/content/ProsePage';
import { loadNetwork, NetworkPage } from '@/features/network/NetworkPage';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'network' });
  return { title: t('h1') };
}

export default async function NetworkRoute({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const network = await loadNetwork();
  if (!network) {
    const t = await getTranslations('network');
    return (
      <ProsePage title={t('h1')}>
        <p className="m-0 text-text2">{t('unavailable')}</p>
      </ProsePage>
    );
  }
  return <NetworkPage network={network} locale={locale} />;
}
