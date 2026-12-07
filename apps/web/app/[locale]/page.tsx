import { Suspense } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Faq } from '@/components/content/Faq';
import { MeasurePanel } from '@/features/measure/MeasurePanel';
import { pageContainer } from '@/components/ui/buttonStyles';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('measure');
  const items = (['1', '2', '3', '4'] as const).map((n) => ({ question: t(`faq.q${n}`), answer: t(`faq.a${n}`) }));
  return (
    <>
      <Suspense
        fallback={
          <main className={`${pageContainer} flex flex-col gap-8 py-8 md:py-[72px]`}>
            <h1 className="title-display m-0 max-w-[16ch] text-[28px] md:text-[42px]">{t('h1')}</h1>
            <p className="m-0 max-w-[46ch] text-[18px] text-text2">{t('lead')}</p>
          </main>
        }
      >
        <MeasurePanel />
      </Suspense>
      <Faq title={t('faqTitle')} items={items} />
    </>
  );
}
