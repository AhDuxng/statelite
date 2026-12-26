import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ContactSection } from '@/components/content/ContactSection';
import { GuideView } from '@/features/guide/components/GuideView';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'guide' });
  return { title: t('h1'), description: t('lead') };
}

export default async function GuidePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('guide');
  const nav = await getTranslations('nav');
  const measure = await getTranslations('measure');
  return (
    <GuideView
      labels={{
        h1: t('h1'),
        lead: t('lead'),
        cta: t('cta'),
        stepsAria: t('stepsAria'),
        startLabel: measure('start'),
        readH: t('readH'),
        moreH: t('moreH'),
      }}
      steps={([1, 2, 3, 4] as const).map((number) => ({ number, title: t(`step${number}h`), text: t(`step${number}`) }))}
      metrics={[
        { name: measure('dl'), meaning: t('dl'), better: t('higher') },
        { name: measure('ul'), meaning: t('ul'), better: t('higher') },
        { name: measure('rttIdle'), meaning: t('idle'), better: t('lower') },
        { name: measure('rttLoaded'), meaning: t('loaded'), better: t('lower') },
      ]}
      links={[
        { href: '/history', label: nav('history'), text: t('goHistory') },
        { href: '/charts', label: nav('charts'), text: t('goCharts') },
        { href: '/map', label: nav('map'), text: t('goMap') },
        { href: '/reports', label: nav('reports'), text: t('goReports') },
        { href: '/discussions', label: nav('discussions'), text: t('goDiscussions') },
      ]}
      contact={<ContactSection />}
    />
  );
}
