'use client';

import { useTranslations } from 'next-intl';
import { FitForList } from './components/FitForList';
import { useInsights } from './hooks/useInsights';

export function InsightsAside({ sessionId }: { sessionId: string }) {
  const t = useTranslations('insights');
  const resultT = useTranslations('result');
  const insights = useInsights(sessionId);
  const data = insights.data;
  if (!data?.enabled || data.needs.length === 0) return null;
  return (
    <FitForList
      title={resultT('fitFor')}
      items={data.needs.map((need) => ({ name: t(need.key), verdict: t(need.rating), rating: need.rating }))}
    />
  );
}
