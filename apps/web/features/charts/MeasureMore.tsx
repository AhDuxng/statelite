'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import type { ChartMetric, Charts } from '@statelite/api-client/types';
import { phasesForMode } from '@statelite/engine/protocol';
import { linkButton, outlineButton, primaryButton } from '@/components/ui/buttonStyles';
import { AuthDialog } from '@/features/account/AuthDialog';
import { useReturnTo } from '@/features/account/hooks/useReturnTo';
import { useConnectionInfo } from '@/features/connection/hooks/useConnectionInfo';
import { MeasureDialogs } from '@/features/measure/MeasureDialogs';
import { useLiveGauge } from '@/features/measure/hooks/useLiveGauge';
import { useMeasureGate } from '@/features/measure/hooks/useMeasureGate';
import { useNodeSelection } from '@/features/measure/hooks/useNodeSelection';
import { estimateSeconds } from '@/features/measure/lib/modes';
import { useSpeedUnit } from '@/features/settings/hooks/useSpeedUnit';
import { Link } from '@/i18n/navigation';
import { formatDataSize, formatDateTime, formatTime } from '@/lib/format';
import { MorePanel, RequestForm } from './components/MorePanel';
import { SeriesProgress } from './components/SeriesProgress';
import { chartsQuery } from './hooks/useCharts';
import { useMeasureSeries } from './hooks/useMeasureSeries';
import { useRequestSeries, useSeriesAccess } from './hooks/useSeriesAccess';
import type { ChartPeriod } from './lib/chartState';

const phases = phasesForMode('speed');
// Computing one result and starting the next test takes this long on top of the test itself.
const secondsBetweenTests = 8;

interface MeasureMoreProps {
  have: number;
  need: number;
  testDataMb: number | null;
  metric: ChartMetric;
  period: ChartPeriod;
  onActiveChange: (active: boolean) => void;
}

export function MeasureMore({ have, need, testDataMb, metric, period, onActiveChange }: MeasureMoreProps) {
  const t = useTranslations('charts');
  const measureT = useTranslations('measure');
  const phaseT = useTranslations('phases');
  const common = useTranslations('common');
  const locale = useLocale();
  const { unit } = useSpeedUnit();
  const queryClient = useQueryClient();
  const canMeasure = useConnectionInfo().data?.canMeasure;
  const access = useSeriesAccess();
  const request = useRequestSeries();
  const nodes = useNodeSelection(null);
  const gate = useMeasureGate();
  const series = useMeasureSeries();
  const { measurement, state } = series;
  const { valueRef } = useLiveGauge(measurement.liveStore, unit, locale);
  const [authOpen, setAuthOpen] = useState(false);
  const returnTo = useReturnTo();

  const active = state.kind === 'running' || state.kind === 'waiting';
  useEffect(() => onActiveChange(active), [active, onActiveChange]);

  const missing = Math.max(0, need - have);
  const plannedMb = testDataMb === null ? null : testDataMb * missing;
  const size = formatDataSize(plannedMb, locale);
  const cost = t(plannedMb === null ? 'costTime' : 'cost', {
    minutes: Math.ceil((missing * (estimateSeconds('speed') + secondsBetweenTests)) / 60),
    size: `${size.value} ${size.unit}`,
  });

  const start = () =>
    gate.request((answers) => {
      const query = chartsQuery('me', metric, period);
      void series.start({
        target: need,
        node: nodes.selectedNode,
        answers,
        countTests: async () => {
          const data: Charts = await query.queryFn();
          queryClient.setQueryData(query.queryKey, data);
          return data.nSessions;
        },
        currentFix: gate.geo.best,
        onEnd: () => {
          gate.geo.stop();
          void access.refetch();
        },
      });
    }, plannedMb ?? 0);

  const manual = (
    <p className="m-0 text-[14px] text-text2">
      {t.rich('manual', { link: (text) => <Link href="/" className="underline underline-offset-4">{text}</Link> })}
    </p>
  );

  const problem = state.kind === 'stopped' && state.reason !== 'aborted' ? (state.reason === 'notStarlink' || state.reason === 'notCounted' ? t(state.reason) : measureT(state.reason)) : null;

  let title = have === 0 ? t('haveNone') : t('have', { have, need });
  let body;
  if (gate.locating) {
    body = (
      <div className="flex flex-col items-start gap-3">
        <p className="m-0 text-[15px] text-text2">{measureT('locating')}</p>
        <button type="button" onClick={gate.skipLocation} className={outlineButton}>
          {measureT('locationSkip')}
        </button>
      </div>
    );
  } else if (state.kind === 'running') {
    title = t('running', { number: Math.min(need, state.counted + 1), need });
    const status = measurement.status === 'processing' ? measureT('processing') : measurement.phase ? phaseT(measurement.phase) : measureT('starting');
    body = (
      <SeriesProgress
        phaseLabel={status}
        unit={unit === 'mbit' ? common('mbps') : common('mBps')}
        valueRef={valueRef}
        phases={phases.map((name) => ({ name, label: phaseT(name) }))}
        current={measurement.phase}
        done={measurement.donePhases}
        note={t('keepOpen')}
        stopLabel={measureT('stop')}
        onStop={series.stop}
      />
    );
  } else if (state.kind === 'waiting') {
    title = t('have', { have: state.counted, need });
    body = (
      <div className="flex flex-col items-start gap-3">
        <p className="m-0 text-[15px] text-text2">{t(state.reason === 'rateLimited' ? 'waitLimit' : 'waitBusy', { time: formatTime(new Date(state.until).toISOString(), locale) })}</p>
        <button type="button" onClick={series.stop} className={outlineButton}>
          {measureT('stop')}
        </button>
      </div>
    );
  } else if (access.data?.access === 'approved') {
    body = (
      <>
        <p className="m-0 max-w-[62ch] text-[15px] text-text2">{canMeasure === false ? t('notStarlink') : cost}</p>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={start} disabled={canMeasure !== true || nodes.pinging || !nodes.selectedNode} className={primaryButton}>
            {t('measureMore', { count: missing })}
          </button>
        </div>
      </>
    );
  } else if (access.data?.access === 'pending') {
    body = (
      <>
        <p className="m-0 max-w-[62ch] text-[15px] text-text2">{t('pending', { time: access.data.requestedAt ? formatDateTime(access.data.requestedAt, locale) : '' })}</p>
        {manual}
      </>
    );
  } else {
    const denied = access.data?.access === 'denied';
    body = (
      <>
        <p className="m-0 max-w-[62ch] text-[15px] text-text2">{denied ? t('denied') : t('askWhy', { need, cost })}</p>
        {access.data?.access === 'signedOut' ? (
          <button type="button" onClick={() => setAuthOpen(true)} className={`${primaryButton} self-start`}>
            {t('signInToAsk')}
          </button>
        ) : access.data ? (
          <RequestForm label={t('reason')} submitLabel={t('sendRequest')} pending={request.isPending} error={request.isError ? t('requestFailed') : null} onSubmit={(reason) => request.mutate(reason)} />
        ) : access.isError ? (
          <button type="button" className={`${linkButton} self-start`} onClick={() => void access.refetch()}>
            {common('retry')}
          </button>
        ) : null}
        {manual}
      </>
    );
  }

  return (
    <>
      <MorePanel title={title} have={state.kind === 'running' || state.kind === 'waiting' ? state.counted : have} need={need}>
        {problem ? (
          <p role="alert" className="m-0 text-[15px] text-danger">
            {problem}
          </p>
        ) : null}
        {body}
      </MorePanel>
      <AuthDialog open={authOpen} onOpenChange={setAuthOpen} returnTo={returnTo} purpose="series" />
      <MeasureDialogs gate={gate} />
    </>
  );
}
