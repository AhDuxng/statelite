import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { pageContainer, primaryButton } from '@/components/ui/buttonStyles';

export default async function NotFound() {
  const t = await getTranslations('errors');
  return (
    <main className={`${pageContainer} flex flex-col items-start gap-6 py-24`}>
      <h1 className="title-display m-0 text-[36px]">{t('pageNotFound')}</h1>
      <Link href="/" className={primaryButton}>
        {t('backHome')}
      </Link>
    </main>
  );
}
