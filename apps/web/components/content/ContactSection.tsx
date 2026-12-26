import { getTranslations } from 'next-intl/server';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { contactUrl } from '@/lib/contact';

export async function ContactSection() {
  const t = await getTranslations('contact');
  const common = await getTranslations('common');
  return (
    <section id="contact" className="flex scroll-mt-8 flex-col gap-3">
      <h2 className="m-0 text-[20px] font-medium text-deep">{t('h')}</h2>
      <p className="m-0 max-w-[60ch] text-[16px] text-text2">{t('body')}</p>
      <ExternalLink href={contactUrl} newTabLabel={common('newTab')} className="self-start font-medium">
        {t('open')}
      </ExternalLink>
    </section>
  );
}
