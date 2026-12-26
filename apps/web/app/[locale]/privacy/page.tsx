import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ContactSection } from '@/components/content/ContactSection';
import { ProsePage, ProseSection } from '@/components/content/ProsePage';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'privacy' });
  return { title: t('h1'), description: t('lead') };
}

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('privacy');
  return (
    <ProsePage title={t('h1')} lead={t('lead')}>
      <ProseSection title={t('collectH')}>
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5">
          {(['1', '2', '3', '4', '5'] as const).map((n) => (
            <li key={n}>{t(`collect${n}`)}</li>
          ))}
        </ul>
      </ProseSection>
      <ProseSection title={t('notCollectH')}>
        <p className="m-0">{t('notCollect')}</p>
      </ProseSection>
      <ProseSection title={t('publishH')}>
        <p className="m-0">{t('publish')}</p>
      </ProseSection>
      <ProseSection title={t('rightsH')}>
        <p className="m-0">{t('rights')}</p>
      </ProseSection>
      <ProseSection title={t('retentionH')}>
        <p className="m-0">{t('retention')}</p>
      </ProseSection>
      <div className="border-t border-line pt-6">
        <ContactSection />
      </div>
    </ProsePage>
  );
}
