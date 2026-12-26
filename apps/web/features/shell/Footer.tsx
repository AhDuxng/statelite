import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { pageContainer } from '@/components/ui/buttonStyles';
import { contactUrl } from '@/lib/contact';

export async function Footer() {
  const t = await getTranslations('footer');
  const common = await getTranslations('common');
  return (
    <footer className="border-t border-line">
      <div className={`${pageContainer} flex flex-wrap gap-x-6 gap-y-3 py-6 text-[14px] text-text3`}>
        <span>© Statelite</span>
        <Link href="/guide">{t('guide')}</Link>
        <Link href="/privacy">{t('privacy')}</Link>
        <Link href="/about">{t('about')}</Link>
        <ExternalLink href={contactUrl} newTabLabel={common('newTab')}>
          {t('contact')}
        </ExternalLink>
        <span className="ml-auto">{t('notAffiliated')}</span>
      </div>
    </footer>
  );
}
