import { getTranslations } from 'next-intl/server';
import { Faq } from '@/components/content/Faq';

export async function MapFaq() {
  const t = await getTranslations('map');
  const items = (['1', '2', '3', '4'] as const).map((n) => ({ question: t(`faq.q${n}`), answer: t(`faq.a${n}`) }));
  return <Faq title={t('howH')} items={items} />;
}
