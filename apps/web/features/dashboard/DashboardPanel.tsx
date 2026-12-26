'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { LatencyPath } from '@/components/charts/LatencyPath';
import { Segmented } from '@/components/ui/Segmented';
import { pageContainer } from '@/components/ui/buttonStyles';
import { useConnectionInfo } from '@/features/connection/hooks/useConnectionInfo';
import { useSpeedUnit } from '@/features/settings/hooks/useSpeedUnit';
import { convertSpeed, formatDate, formatDateTime, formatDayMonth, formatMs, formatNumber, formatSpeed, formatTime } from '@/lib/format';
import { latencyShares } from '@/lib/latencyPath';
import { useLineChart, type ChartSeries } from '@/lib/useLineChart';
import { DashboardHeader } from './components/DashboardHeader';
import { KpiGrid } from './components/KpiGrid';
import { LiveMonitor } from './components/LiveMonitor';
import { RecentTable } from './components/RecentTable';
import { ServerList } from './components/ServerList';
import { TrendPanel } from './components/TrendPanel';
import { useDashboardData } from './hooks/useDashboardData';
import { pingSparkHeight, pingSparkWidth, useLivePing } from './hooks/useLivePing';
import { SkySatellites } from './SkySatellites';
import {
  dashboardWindows,
  latestSessions,
  sessionsIn,
  sessionsPerNode,
  summarize,
  trendMetrics,
  type DashboardSession,
  type DashboardWindow,
  type TrendMetric,
} from './lib/dashboardStats';

const chartHeight = 260;
const recentLimit = 6;
const accessColor = '#39ACB6';
const groundColor = '#1F7F88';

function replaceQuery(range: DashboardWindow, metric: TrendMetric) {
  const params = new URLSearchParams(window.location.search);
  params.set('w', range);
  params.set('m', metric);
  window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
}

export function DashboardPanel({ initialWindow, initialMetric }: { initialWindow: DashboardWindow; initialMetric: TrendMetric }) {
  const t = useTranslations('dashboard');
  const pathT = useTranslations('latencyPath');
  const common = useTranslations('common');
  const locale = useLocale();
  const { unit } = useSpeedUnit();
  const unitLabel = unit === 'mbit' ? common('mbps') : common('mBps');
  const [range, setRange] = useState(initialWindow);
  const [metric, setMetric] = useState(initialMetric);
  const [monitorId, setMonitorId] = useState<string | null>(null);
  const data = useDashboardData();

  const now = data.computedAt ? Date.parse(data.computedAt) : 0;
  const sessions = sessionsIn(data.points, 'VN', range, now);
  const summary = summarize(sessions);
  const perNode = sessionsPerNode(sessions);

  const readyNodes = data.nodes.filter((node) => node.status === 'ready');
  const monitored = readyNodes.find((node) => node.id === monitorId) ?? readyNodes[0] ?? null;
  const canMeasure = useConnectionInfo().data?.canMeasure;
  const monitorAvailable = monitored !== null && canMeasure !== false;
  const ping = useLivePing(canMeasure ? (monitored?.pingUrl ?? null) : null, locale);

  const nodeName = (id: string) => data.nodes.find((node) => node.id === id)?.name ?? id;
  const provinceName = (code: string | null) => {
    const feature = code ? data.provinces?.features.find((item) => item.properties.code === code) : undefined;
    return feature ? (locale === 'vi' ? feature.properties.nameVi : feature.properties.nameEn) : null;
  };
  const countryName = (iso2: string) => {
    const country = data.countries.find((item) => item.iso2 === iso2);
    return country ? (locale === 'vi' ? country.nameVi : country.nameEn) : iso2;
  };
  const sessionTime = (session: DashboardSession) => {
    const iso = new Date(session.time).toISOString();
    return session.dateOnly ? formatDate(iso, locale) : formatDateTime(iso, locale);
  };

  const metricLabel: Record<TrendMetric, string> = {
    dl: t('metricDl'),
    ul: t('metricUl'),
    rtt: t('metricRtt'),
    path: t('metricPath'),
  };
  const chartSessions = sessions.filter((session) =>
    metric === 'path' ? session.pop != null && session.acc != null : session[metric] != null,
  );
  const speedValues = (pick: (session: DashboardSession) => number | null) =>
    chartSessions.map((session) => {
      const value = pick(session);
      return value == null ? null : convertSpeed(value, unit);
    });
  const series: ChartSeries[] =
    metric === 'dl'
      ? [{ values: speedValues((session) => session.dl), color: accessColor, label: metricLabel.dl }]
      : metric === 'ul'
        ? [{ values: speedValues((session) => session.ul), color: accessColor, label: metricLabel.ul }]
        : metric === 'rtt'
          ? [{ values: chartSessions.map((session) => session.rtt), color: groundColor, label: metricLabel.rtt }]
          : [
              { values: chartSessions.map((session) => session.acc), color: accessColor, label: pathT('access') },
              { values: chartSessions.map((session) => session.pop), color: groundColor, label: pathT('ground') },
            ];
  const chartUnit = metric === 'dl' || metric === 'ul' ? unitLabel : common('ms');
  const readoutRef = useRef<HTMLParagraphElement>(null);
  const readoutHint = t('trendHint');
  const spanMs = chartSessions.length > 1 ? (chartSessions[chartSessions.length - 1]?.time ?? 0) - (chartSessions[0]?.time ?? 0) : 0;
  const chartValue = (value: number | null | undefined) =>
    value == null ? common('dash') : metric === 'dl' || metric === 'ul' ? formatNumber(value, locale, 0) : formatMs(value, locale);
  const chartRef = useLineChart(
    chartSessions.length > 0
      ? {
          x: chartSessions.map((session) => session.time / 1000),
          series,
          xIsTime: true,
          formatX: (value) => {
            const iso = new Date(value * 1000).toISOString();
            return spanMs <= 24 * 3_600_000 ? formatTime(iso, locale) : formatDayMonth(iso, locale);
          },
          formatY: (value) => formatNumber(value, locale, 0),
          onCursor: (index) => {
            const element = readoutRef.current;
            if (!element) return;
            const session = index === null ? undefined : chartSessions[index];
            if (!session) {
              element.textContent = readoutHint;
              return;
            }
            const values = series.map((item) => `${item.label} ${chartValue(item.values[index ?? 0])} ${chartUnit}`).join(' - ');
            element.textContent = `${sessionTime(session)} - ${values}`;
          },
        }
      : null,
    chartHeight,
  );
  const legend =
    metric === 'path'
      ? [
          { label: `${pathT('access')} - ${chartUnit}`, color: accessColor },
          { label: `${pathT('ground')} - ${chartUnit}`, color: groundColor },
        ]
      : [];
  const chartEmpty = data.loading ? t('loading') : chartSessions.length === 0 ? (metric === 'path' ? t('trendPathEmpty') : t('trendEmpty')) : null;

  const shares = summary.acc != null && summary.pop != null ? latencyShares(summary.acc, summary.pop) : null;
  const pathNodes = sessions.filter((session) => session.pop != null && session.acc != null).map((session) => session.node);
  const pathServer = pathNodes.length > 0 ? nodeName(pathNodes[pathNodes.length - 1] ?? '') : '';

  const windowLabel: Record<DashboardWindow, string> = { '1': t('window1'), '7': t('window7'), '30': t('window30'), all: t('windowAll') };
  const statusLabel = { ready: t('statusReady'), busy: t('statusBusy'), soon: t('statusSoon') };

  return (
    <main className={`${pageContainer} flex animate-fade-up flex-col gap-10 py-10 md:py-14`}>
      <DashboardHeader
        title={t('h1')}
        lead={t('lead')}
        liveLabel={t('live')}
        updated={data.computedAt ? t('updated', { time: formatDateTime(data.computedAt, locale) }) : null}
        windowPicker={
          <Segmented
            label={t('windowAria')}
            options={dashboardWindows.map((value) => ({ value, label: windowLabel[value] }))}
            value={range}
            onChange={(next) => {
              setRange(next);
              replaceQuery(next, metric);
            }}
          />
        }
      />
      {data.failed ? (
        <p className="m-0 rounded-lg border border-line bg-panel p-4 text-[14px] text-danger" role="alert">
          {t('error')}
        </p>
      ) : null}
      <div className="flex flex-col gap-6">
        <KpiGrid
          ariaLabel={t('kpiAria')}
          items={[
            { label: t('kpiSessions'), value: formatNumber(summary.sessions, locale, 0), unit: t('kpiSessionsUnit') },
            { label: t('kpiDl'), value: formatSpeed(summary.dl, unit, locale), unit: t('kpiMedian', { unit: unitLabel }) },
            { label: t('kpiUl'), value: formatSpeed(summary.ul, unit, locale), unit: t('kpiMedian', { unit: unitLabel }) },
            { label: t('kpiRtt'), value: formatMs(summary.rtt, locale), unit: t('kpiMedian', { unit: common('ms') }) },
          ]}
        />
        <LiveMonitor
          labels={{
            title: t('monitorH'),
            subtitle: t('monitorSub', { server: monitored?.name ?? '-' }),
            toggle: ping.state === 'running' ? t('monitorPause') : t('monitorResume'),
            unit: common('ms'),
            min: t('monitorMin'),
            median: t('monitorMedian'),
            loss: t('monitorLoss'),
            count: t('monitorCount'),
            outages: t('monitorOutages'),
            longest: t('monitorLongest'),
            chart: t('monitorAria'),
            noteLabel: t('howMeasured'),
            note: t('monitorNote'),
            status: ping.state === 'paused' ? t('monitorPaused') : ping.state === 'timedOut' ? t('monitorTimedOut') : null,
          }}
          refs={ping.refs}
          running={ping.state === 'running' && monitored !== null && canMeasure === true}
          available={monitorAvailable}
          emptyText={canMeasure === false ? t('monitorNotStarlink') : t('monitorNoServer')}
          sparkWidth={pingSparkWidth}
          sparkHeight={pingSparkHeight}
          serverPicker={
            readyNodes.length > 1 && monitored ? (
              <Segmented
                label={t('monitorServerAria')}
                size="sm"
                options={readyNodes.map((node) => ({ value: node.id, label: node.name }))}
                value={monitored.id}
                onChange={setMonitorId}
              />
            ) : null
          }
          onToggle={ping.toggle}
        />
      </div>
      <TrendPanel
        title={t('trendH', { unit: chartUnit })}
        metricPicker={
          <Segmented
            label={t('metricAria')}
            size="sm"
            options={trendMetrics.map((value) => ({ value, label: metricLabel[value] }))}
            value={metric}
            onChange={(next) => {
              setMetric(next);
              replaceQuery(range, next);
            }}
          />
        }
        chartRef={chartRef}
        chartLabel={t('trendAria', { metric: metricLabel[metric] })}
        height={chartHeight}
        legend={legend}
        emptyText={chartEmpty}
        readoutRef={readoutRef}
        readoutHint={readoutHint}
      />
      {summary.acc != null && summary.pop != null && shares ? (
        <LatencyPath
          title={pathT('h')}
          lead={t('pathLead', { count: summary.pathSessions })}
          stops={[
            { label: pathT('device'), sub: pathT('deviceSub') },
            { label: pathT('pop'), sub: pathT('popSub') },
            { label: pathT('server'), sub: pathServer },
          ]}
          segments={[
            { label: pathT('access'), sub: pathT('accessSub'), value: formatMs(summary.acc, locale), share: shares[0] },
            { label: pathT('ground'), sub: pathT('groundSub'), value: formatMs(summary.pop, locale), share: shares[1] },
          ]}
          total={{ label: pathT('total'), value: formatMs(summary.acc + summary.pop, locale) }}
          unit={common('ms')}
          noteLabel={pathT('noteLabel')}
          note={pathT('note')}
        />
      ) : (
        <section className="flex flex-col gap-2 rounded-2xl border border-line bg-panel p-5 md:p-7">
          <h2 className="m-0 text-[20px] font-medium text-deep">{pathT('h')}</h2>
          <p className="m-0 text-[14px] text-muted">{data.loading ? t('loading') : t('pathEmpty')}</p>
        </section>
      )}
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-12">
        <RecentTable
          title={t('recentH')}
          labels={{
            time: t('colTime'),
            place: t('colPlace'),
            server: t('colServer'),
            dl: `${t('colDl')} (${unitLabel})`,
            ul: `${t('colUl')} (${unitLabel})`,
            rtt: t('colRtt'),
          }}
          rows={latestSessions(sessions, recentLimit).map((session) => ({
            shareId: session.shareId,
            time: sessionTime(session),
            place: provinceName(session.province) ?? countryName(session.country),
            server: nodeName(session.node),
            dl: formatSpeed(session.dl, unit, locale),
            ul: formatSpeed(session.ul, unit, locale),
            rtt: formatMs(session.rtt, locale),
          }))}
          emptyText={data.loading ? t('loading') : t('recentEmpty')}
        />
        <div className="flex min-w-0 flex-col gap-10">
          <ServerList
            title={t('serversH')}
            monitoringLabel={t('monitoring')}
            items={data.nodes.map((node) => ({
              id: node.id,
              name: node.name,
              place: [node.city, node.region].filter(Boolean).join(' - '),
              status: node.status,
              statusLabel: statusLabel[node.status],
              sessions: t('serverSessions', { count: perNode[node.id] ?? 0 }),
              monitored: canMeasure === true && node.id === monitored?.id,
            }))}
          />
          <SkySatellites />
        </div>
      </div>
      <div className="flex flex-col gap-2 text-[13px] text-muted">
        <p className="m-0 max-w-[760px]">{t('note')}</p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/reports" className="font-medium">
            {t('reportsLink')}
          </Link>
        </div>
      </div>
    </main>
  );
}
