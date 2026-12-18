'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { phasesForMode } from '@statelite/engine/protocol';
import { ConnectionInfoPanel } from '@/features/connection/ConnectionInfoPanel';
import { useConnectionInfo } from '@/features/connection/hooks/useConnectionInfo';
import { useDataUsage } from '@/features/settings/hooks/useDataUsage';
import { useSpeedUnit } from '@/features/settings/hooks/useSpeedUnit';
import { useWarnLimit } from '@/features/settings/hooks/useWarnLimit';
import { formatClock, formatMs } from '@/lib/format';
import { parseMeasureParams } from '@/lib/urlParams';
import { ConsentSheet } from './components/ConsentSheet';
import { DebugLog } from './components/DebugLog';
import { IdlePanel } from './components/IdlePanel';
import { MeasureView } from './components/MeasureView';
import { ModeSelector } from './components/ModeSelector';
import { NotStarlinkNotice } from './components/NotStarlinkNotice';
import { RunningPanel } from './components/RunningPanel';
import { ScanPanel, type ScanStep } from './components/ScanPanel';
import { StatusPanel } from './components/StatusPanel';
import { UsageWarnDialog } from './components/UsageWarnDialog';
import { useConsentFlow, type ConsentAnswers } from './hooks/useConsentFlow';
import { useGeolocation } from './hooks/useGeolocation';
import { useLiveChart } from './hooks/useLiveChart';
import { useLiveGauge } from './hooks/useLiveGauge';
import { useLiveTiles } from './hooks/useLiveTiles';
import { LiveTiles } from './components/LiveTiles';
import { useMeasurement } from './hooks/useMeasurement';
import { useNodeSelection } from './hooks/useNodeSelection';
import { chooserModes, effectiveMode, estimateSeconds, type ChooserMode } from './lib/modes';
import { ServerPicker } from './ServerPicker';

export function MeasurePanel() {
  const t = useTranslations('measure');
  const common = useTranslations('common');
  const phaseT = useTranslations('phases');
  const modeT = useTranslations('modes');
  const notStarlinkT = useTranslations('notStarlink');
  const scanT = useTranslations('scan');
  const locale = useLocale();
  const searchParams = useSearchParams();
  const params = parseMeasureParams(new URLSearchParams(searchParams.toString()));

  const { unit } = useSpeedUnit();
  const { limitGb } = useWarnLimit();
  const usage = useDataUsage(limitGb !== null);
  const connectionInfo = useConnectionInfo();
  const nodeSelection = useNodeSelection(params.node);
  const geo = useGeolocation();
  const measurement = useMeasurement(params.debug);
  const consent = useConsentFlow();

  const [chooser, setChooser] = useState<ChooserMode>('full');
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [warnOpen, setWarnOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const skipLocationRef = useRef<(() => void) | null>(null);
  const autoRanRef = useRef(false);

  const mode = effectiveMode(chooser, params.test);
  const { status } = measurement;
  const running = status === 'running';
  const busy = locating || status === 'starting' || running || status === 'processing';
  const gauge = useLiveGauge(measurement.liveStore, unit, locale);
  const liveTiles = useLiveTiles(measurement.liveStore, unit, locale);
  const chartRef = useLiveChart(measurement.liveStore, running);
  const unitLabel = unit === 'mbit' ? common('mbps') : common('mBps');

  const launch = async (answers: ConsentAnswers) => {
    setLocating(true);
    const skipped = new Promise<void>((resolve) => {
      skipLocationRef.current = resolve;
    });
    await Promise.race([geo.start(), skipped]);
    skipLocationRef.current = null;
    setLocating(false);
    void measurement.start({
      node: nodeSelection.selectedNode,
      mode,
      connectionType: answers.connectionType,
      purchaseChannel: answers.purchaseChannel,
      finishLocation: geo.stop,
    });
  };

  const proceed = () => consent.begin((answers) => void launch(answers));

  const requestStart = () => {
    const usedMb = usage.data?.dataUsedMb ?? 0;
    if (limitGb !== null && usedMb >= limitGb * 1024) {
      setWarnOpen(true);
      return;
    }
    proceed();
  };

  const ready = !nodeSelection.loading && !nodeSelection.pinging;
  const connection = connectionInfo.data;
  const canMeasure = connection?.canMeasure === true;
  useEffect(() => {
    if (!params.run || autoRanRef.current || !ready || !canMeasure) return;
    autoRanRef.current = true;
    requestStart();
  });

  const networkText = connectionInfo.isPending
    ? t('networkChecking')
    : connection
      ? connection.isStarlink
        ? t('networkStarlink', { asn: connection.asn ?? '' })
        : t('networkOther', { isp: connection.isp ?? common('unknown') })
      : t('networkUnknown');

  const node = nodeSelection.selectedNode;
  const nodeRtt = node ? nodeSelection.rtts[node.id] : undefined;
  const serverText = node ? t('serverLine', { name: node.name, id: node.id }) : nodeSelection.loading || nodeSelection.pinging ? t('serverPicking') : t('serverNone');
  const serverMeta = [
    typeof nodeRtt === 'number' ? t('serverRtt', { rtt: formatMs(nodeRtt, locale) }) : null,
    node && nodeSelection.selectionMode === 'auto' ? `(${common('auto')})` : null,
  ]
    .filter(Boolean)
    .join(' ');

  const locationText =
    geo.status === 'pending'
      ? t('locationWaiting')
      : geo.status === 'ok' && geo.fix
        ? t('locationGps', { accuracy: Math.round(geo.fix.accuracyM) })
        : geo.status === 'denied'
          ? t('locationDenied')
          : t('locationNone');

  const phases = phasesForMode(mode).map((name) => ({ name, label: phaseT(name) }));
  const seconds = estimateSeconds(mode);

  const errorMessage = measurement.error && measurement.error !== 'aborted' ? t(measurement.error) : null;

  let panel;
  if (status === 'notStarlink') {
    panel = (
      <NotStarlinkNotice
        labels={{
          h1: notStarlinkT('h1'),
          body: notStarlinkT('body'),
          detected: notStarlinkT('detected'),
          checkH: notStarlinkT('checkH'),
          checks: [notStarlinkT('c1'), notStarlinkT('c2'), notStarlinkT('c3')],
          retry: notStarlinkT('retry'),
          seeMap: notStarlinkT('seeMap'),
        }}
        detectedValue={connection?.isp ? notStarlinkT('detectedValue', { isp: connection.isp, asn: connection.asn ?? '' }) : null}
        onRetry={() => {
          measurement.reset();
          void connectionInfo.refetch();
        }}
      />
    );
  } else if (locating) {
    panel = <StatusPanel message={t('locating')} busy actionLabel={t('locationSkip')} onAction={() => skipLocationRef.current?.()} />;
  } else if (running) {
    panel = (
      <RunningPanel
        labels={{
          gauge: t('gaugeAria'),
          liveLabel: measurement.phase ? phaseT(measurement.phase) : t('starting'),
          chart: t('chartAria'),
          legendThroughput: t('legendThroughput'),
          legendRtt: t('legendRtt'),
          stop: t('stop'),
          seeResult: t('seeResult'),
          unit: unitLabel,
          ms: common('ms'),
          totalClock: formatClock(seconds),
          status: null,
        }}
        phases={phases}
        current={measurement.phase}
        done={measurement.donePhases}
        arcRef={gauge.arcRef}
        valueRef={gauge.valueRef}
        clockRef={gauge.clockRef}
        chartRef={chartRef}
        tiles={
          <LiveTiles
            label={t('liveTilesAria')}
            tiles={[
              { metric: 'dl', label: t('dl'), unit: unitLabel },
              { metric: 'ul', label: t('ul'), unit: unitLabel },
              { metric: 'rttIdle', label: t('rttIdle'), unit: common('ms') },
              { metric: 'rttLoaded', label: t('rttLoaded'), unit: common('ms') },
              { metric: 'jitter', label: t('liveJitter'), unit: common('ms') },
              { metric: 'loss', label: t('liveLoss'), unit: '%' },
            ]}
            valueRefs={liveTiles.valueRefs}
            sparkRefs={liveTiles.sparkRefs}
          />
        }
        canStop
        onStop={measurement.abort}
      />
    );
  } else if (status === 'starting' || status === 'processing') {
    panel = <StatusPanel message={status === 'starting' ? t('starting') : t('processing')} busy />;
  } else if (status === 'processingLate') {
    panel = <StatusPanel message={t('processingLate')} busy={false} linkHref="/history" linkLabel={t('openHistory')} />;
  } else if (status === 'idle' && measurement.error === null && (!canMeasure || (!ready && !nodeSelection.failed))) {
    const networkStep: ScanStep = connection
      ? canMeasure
        ? {
            label: scanT('network'),
            value: connection.isStarlink
              ? connection.pop
                ? scanT('networkStarlinkPop', { asn: connection.asn ?? '', pop: connection.pop })
                : scanT('networkStarlink', { asn: connection.asn ?? '' })
              : scanT('networkTest'),
            state: 'ok',
          }
        : { label: scanT('network'), value: scanT('networkOther'), state: 'fail' }
      : connectionInfo.isError
        ? { label: scanT('network'), value: scanT('apiDown'), state: 'fail' }
        : { label: scanT('network'), value: t('networkChecking'), state: 'pending' };
    const serverStep: ScanStep = node
      ? { label: scanT('server'), value: [node.name, typeof nodeRtt === 'number' ? t('serverRtt', { rtt: formatMs(nodeRtt, locale) }) : null].filter(Boolean).join(' - '), state: ready ? 'ok' : 'pending' }
      : { label: scanT('server'), value: nodeSelection.failed ? t('serverNone') : t('serverPicking'), state: nodeSelection.failed ? 'fail' : 'pending' };
    const notStarlink = connection !== undefined && !canMeasure;
    panel = (
      <ScanPanel
        title={notStarlink ? scanT('titleNotStarlink') : scanT('titleSearching')}
        body={notStarlink ? scanT('bodyNotStarlink') : connectionInfo.isError ? scanT('bodyApiDown') : scanT('bodySearching')}
        retrying={notStarlink || connectionInfo.isError ? scanT('retrying') : null}
        steps={[networkStep, serverStep]}
        tips={notStarlink ? [notStarlinkT('c1'), notStarlinkT('c2'), notStarlinkT('c3')] : []}
        mapLabel={notStarlink ? notStarlinkT('seeMap') : null}
        failed={notStarlink || connectionInfo.isError}
      />
    );
  } else if (status === 'error') {
    panel = <StatusPanel message={errorMessage ?? t('failed')} busy={false} actionLabel={common('retry')} onAction={measurement.reset} />;
  } else {
    panel = (
      <IdlePanel
        gaugeLabel={t('gaugeAria')}
        startLabel={t('start')}
        startAria={t('startAria')}
        hint={measurement.error === 'aborted' ? t('aborted') : t('startHint', { seconds })}
        disabled={!ready && !nodeSelection.failed}
        metrics={[
          { label: t('dl'), value: common('dash') },
          { label: t('ul'), value: common('dash') },
          { label: t('rttIdle'), value: common('dash') },
        ]}
        onStart={requestStart}
      />
    );
  }

  return (
    <>
      <MeasureView
        labels={{
          h1: t('h1'),
          lead: t('lead'),
          network: t('network'),
          netInfo: t('netInfo'),
          verified: t('verified'),
          server: t('server'),
          change: t('change'),
          mode: t('mode'),
          location: t('location'),
          setLocation: t('setLocation'),
          heroAlt: t('heroAlt'),
        }}
        networkText={networkText}
        networkVerified={connection?.isStarlink === true}
        serverText={serverText}
        serverMeta={serverMeta}
        locationText={locationText}
        modeSelector={
          <ModeSelector
            label={t('mode')}
            options={chooserModes.map((value) => ({ value, label: modeT(value) }))}
            value={chooser}
            disabled={busy || params.test !== null}
            onChange={setChooser}
          />
        }
        busy={busy}
        running={running}
        panel={panel}
        onOpenConnection={() => setConnectionOpen(true)}
        onOpenServerPicker={() => setPickerOpen(true)}
        onSetLocation={() => void geo.start().then(geo.stop)}
      />
      {params.debug ? <DebugLog title={t('debugTitle')} lines={measurement.logs} /> : null}
      <ConnectionInfoPanel
        open={connectionOpen}
        onOpenChange={setConnectionOpen}
        serverLabel={node ? t('serverLine', { name: node.name, id: node.id }) : null}
        locationLabel={geo.fix ? locationText : null}
      />
      <ServerPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        nodes={nodeSelection.nodes}
        rtts={nodeSelection.rtts}
        pinging={nodeSelection.pinging}
        selectedId={node?.id ?? null}
        selectionMode={nodeSelection.selectionMode}
        onChoose={nodeSelection.choose}
      />
      <ConsentSheet
        open={consent.open}
        onOpenChange={consent.setOpen}
        showConsent={consent.showConsent}
        askConnection={consent.askConnection}
        askPurchase={consent.askPurchase}
        connection={consent.connection}
        purchase={consent.purchase}
        estimateMb={consent.estimateMb}
        onConnectionChange={consent.setConnection}
        onPurchaseChange={consent.setPurchase}
        onAgree={consent.agree}
      />
      <UsageWarnDialog
        open={warnOpen}
        limitGb={limitGb ?? 0}
        onCancel={() => setWarnOpen(false)}
        onContinue={() => {
          setWarnOpen(false);
          proceed();
        }}
      />
    </>
  );
}
