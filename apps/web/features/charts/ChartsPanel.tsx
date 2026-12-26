'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import type { ChartArea } from '@statelite/api-client/types';
import { linkButton, pageContainer } from '@/components/ui/buttonStyles';
import { Segmented } from '@/components/ui/Segmented';
import { ChartResult } from './ChartResult';
import { MeasureMore } from './MeasureMore';
import { AreaSelect } from './components/AreaSelect';
import { ChoiceBar } from './components/ChoiceBar';
import { ChartKindPicker } from './components/ChartKindPicker';
import { useChartAreas, useCharts } from './hooks/useCharts';
import { areaOptions, busiestArea, chartMetrics, chartPeriods, chartQueryString, homeCountry, scopeGroup, type ChartState, type ScopeGroup } from './lib/chartState';

const groups: ScopeGroup[] = ['me', 'province', 'country'];

export function ChartsPanel({ initial }: { initial: ChartState }) {
  const t = useTranslations('charts');
  const common = useTranslations('common');
  const locale = useLocale();
  const [state, setState] = useState(initial);
  const [seriesActive, setSeriesActive] = useState(false);
  const areas = useChartAreas().data;
  const charts = useCharts(state.scope, state.metric, state.period);
  const { data } = charts;
  const group = scopeGroup(state.scope);

  const update = (change: Partial<ChartState>) => {
    const next = { ...state, ...change };
    setState(next);
    window.history.replaceState(null, '', `?${chartQueryString(next)}`);
  };
  const chooseGroup = (next: ScopeGroup) => {
    if (next === 'me') update({ scope: 'me' });
    else if (next === 'country') update({ scope: homeCountry });
    else update({ scope: busiestArea(areas?.provinces ?? []) ?? '01' });
  };
  const describe = (area: ChartArea) => t('areaOption', { name: locale === 'vi' ? area.nameVi : area.nameEn, count: area.nSessions });

  const own = data?.scope === 'me' && state.scope === 'me' ? data : null;
  const tooFew = own !== null && own.nSessions < own.minTests;
  const hiddenByPeriod = own !== null && tooFew && own.nSessionsAll >= own.minTests;

  return (
    <main className={`${pageContainer} flex animate-fade-up flex-col gap-7 py-10 md:py-14`}>
      <div className="flex flex-col gap-2">
        <h1 className="title-display m-0 text-[32px] md:text-[40px]">{t('h1')}</h1>
        <p className="m-0 text-[15px] text-text2">{t('lead')}</p>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Segmented size="sm" label={t('scopeAria')} value={group} onChange={chooseGroup} options={groups.map((value) => ({ value, label: t(`group.${value}`) }))} />
        {group === 'me' ? null : (
          <AreaSelect
            label={t(group === 'province' ? 'chooseProvince' : 'chooseCountry')}
            areas={areaOptions((group === 'province' ? areas?.provinces : areas?.countries) ?? [], locale)}
            value={state.scope}
            describe={describe}
            onChange={(scope) => update({ scope })}
          />
        )}
        <Segmented size="sm" label={t('periodAria')} value={state.period} onChange={(period) => update({ period })} options={chartPeriods.map((value) => ({ value, label: t(`periods.${value}`) }))} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-8">
        <ChartKindPicker
          label={t('kindAria')}
          value={state.kind}
          names={{ hist: t('kinds.hist'), cdf: t('kinds.cdf'), time: t('kinds.time'), hour: t('kinds.hour'), box: t('kinds.box') }}
          hints={{ hist: t('kindHints.hist'), cdf: t('kindHints.cdf'), time: t('kindHints.time'), hour: t('kindHints.hour'), box: t(group === 'country' ? 'kindHints.boxCountry' : 'kindHints.box') }}
          onChange={(kind) => update({ kind })}
        />
        <div className="flex min-w-0 flex-col gap-6">
          <ChoiceBar label={t('metricAria')} value={state.metric} onChange={(metric) => update({ metric })} options={chartMetrics.map((value) => ({ value, label: t(`metrics.${value}`) }))} />
          {hiddenByPeriod ? (
            <p className="m-0 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[15px] text-text2">
              {t('hiddenByPeriod', { count: own.nSessions, all: own.nSessionsAll })}
              <button type="button" className={linkButton} onClick={() => update({ period: 'all' })}>
                {t('showAll')}
              </button>
            </p>
          ) : null}
          {seriesActive || (own && tooFew && !hiddenByPeriod) ? (
            <MeasureMore
              have={own?.nSessions ?? 0}
              need={data?.minTests ?? 0}
              testDataMb={own?.testDataMb ?? null}
              metric={state.metric}
              period={state.period}
              onActiveChange={setSeriesActive}
            />
          ) : null}
          {data ? (
            <ChartResult kind={state.kind} data={data} stale={charts.isPlaceholderData} />
          ) : charts.isError ? (
            <p role="alert" className="m-0 flex flex-wrap items-baseline gap-x-3 text-[15px] text-text2">
              {t('loadFailed')}
              <button type="button" className={linkButton} onClick={() => void charts.refetch()}>
                {common('retry')}
              </button>
            </p>
          ) : (
            <div role="status" aria-label={common('loading')} className="h-[440px] animate-pulse rounded-2xl bg-panel motion-reduce:animate-none" />
          )}
        </div>
      </div>
    </main>
  );
}
