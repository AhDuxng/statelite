import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { pageContainer } from '@/components/ui/buttonStyles';

export async function Footer() {
  const t = await getTranslations('footer');
  return (
    <footer className="border-t border-line">
      <div className={`${pageContainer} flex flex-wrap gap-x-6 gap-y-3 py-6 text-[14px] text-text3`}>
        <span>© Statelite</span>
        <Link href="/guide">{t('guide')}</Link>
        <Link href="/privacy">{t('privacy')}</Link>
        <Link href="/about">{t('about')}</Link>
        <span className="ml-auto">{t('notAffiliated')}</span>
      </div>
    </footer>
  );
}
