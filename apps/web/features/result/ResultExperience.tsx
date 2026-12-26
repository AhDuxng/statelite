'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { Insights, Metrics } from '@statelite/api-client/types';
import { Disclosure } from '@/components/ui/Disclosure';
import { formatMs, formatSeconds } from '@/lib/format';
import { ExperienceList, type ExperienceItem, type ExperienceTone } from './components/ExperienceList';
import { useInsights } from './hooks/useInsights';

type Need = Insights['needs'][number];

const needKeys = ['streaming', 'gaming', 'videoCall'] as const satisfies readonly Need['key'][];

const ratingTone: Record<Need['rating'], ExperienceTone> = { great: 'strong', good: 'normal', average: 'muted', poor: 'bad', bad: 'bad' };

const gradeTone: Record<NonNullable<Insights['bufferbloat']>['grade'], ExperienceTone> = {
  'A+': 'strong',
  A: 'strong',
  B: 'normal',
  C: 'muted',
  D: 'bad',
  F: 'bad',
};

// Cut, not rounded, so the figure never reads as the bound of the next grade (4.96 ms is A+, "under 5").
function increaseShown(ms: number): number {
  const step = ms >= 100 ? 1 : 0.1;
  return Math.max(Math.floor(ms / step) * step, 0);
}

export function ResultExperience({ sessionId, metrics }: { sessionId: string | null; metrics: Metrics }) {
  const t = useTranslations('insights');
  const resultT = useTranslations('result');
  const common = useTranslations('common');
  const locale = useLocale();
  const insights = useInsights(sessionId);
  const loading = sessionId !== null && insights.isPending;
  const data = insights.data?.enabled ? insights.data : null;
  const grade = data?.bufferbloat ?? null;

  const fit: ExperienceItem[] = loading
    ? needKeys.map((key) => ({ name: t(key), value: common('dash'), detail: null, tone: 'muted' }))
    : (data?.needs ?? []).map((need) => ({ name: t(need.key), value: t(need.rating), detail: null, tone: ratingTone[need.rating] }));

  const tried: ExperienceItem[] = [];
  if (grade) {
    tried.push({
      name: t('bufferbloat'),
      value: grade.grade,
      detail: t('bufferbloatDetail', { ms: formatMs(increaseShown(grade.increaseMs), locale) }),
      tone: gradeTone[grade.grade],
    });
  } else if (loading) {
    tried.push({ name: t('bufferbloat'), value: common('dash'), detail: null, tone: 'muted' });
  }
  if (typeof metrics.browseMsMedian === 'number') {
    tried.push({
      name: resultT('browse'),
      value: `${formatSeconds(metrics.browseMsMedian, locale)} ${common('seconds')}`,
      detail: resultT('browseDetail'),
      tone: 'normal',
    });
  }
  if (metrics.streamMaxLevel) {
    const startup = typeof metrics.streamStartupMs === 'number' ? resultT('videoStartup', { value: formatSeconds(metrics.streamStartupMs, locale) }) : null;
    tried.push({
      name: resultT('video'),
      value: metrics.streamMaxLevel,
      detail: [resultT('videoStalls', { stalls: metrics.streamStalls ?? 0 }), startup].filter(Boolean).join(', '),
      tone: 'normal',
    });
  }

  if (fit.length === 0 && tried.length === 0) return null;
  const notes = [
    fit.length > 0 ? t('note') : null,
    grade ? t('bufferbloatNote') : null,
    typeof metrics.browseMsMedian === 'number' ? resultT('browseNote') : null,
    metrics.streamMaxLevel ? resultT('videoNote') : null,
  ].filter((note): note is string => note !== null);
  return (
    <div className="flex flex-col gap-3">
      <div className={`grid items-start gap-x-12 gap-y-8 ${fit.length > 0 && tried.length > 0 ? 'md:grid-cols-2' : ''}`}>
        {fit.length > 0 ? <ExperienceList title={resultT('fitFor')} items={fit} /> : null}
        {tried.length > 0 ? <ExperienceList title={resultT('triedH')} items={tried} wide={fit.length === 0} /> : null}
      </div>
      <Disclosure label={resultT('howRated')}>
        {notes.map((note) => (
          <p key={note} className="m-0">
            {note}
          </p>
        ))}
      </Disclosure>
    </div>
  );
}
