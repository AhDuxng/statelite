'use client';

import { useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useSpeedUnit } from '@/features/settings/hooks/useSpeedUnit';
import { formatDateTime, formatMs, formatNumber, formatSpeed } from '@/lib/format';
import { metricBreaks, scaleColors, type MapMetric } from '@/lib/mapScale';
import { normalizeText, searchEntries } from '@/lib/search';
import type { Quantiles, WindowKey } from '@/lib/snapshot';
import { AreaSummary } from './components/AreaSummary';
import { CountrySelector } from './components/CountrySelector';
import { MapLegend } from './components/MapLegend';
import { MapView } from './components/MapView';
import { pageContainer } from '@/components/ui/buttonStyles';
import { ProvinceList } from './components/ProvinceList';
import { SearchBox } from './components/SearchBox';
import { Segmented } from '@/components/ui/Segmented';
import { useMapData } from './hooks/useMapData';
import { useMapView, type MapLayerMode, type MapMode } from './hooks/useMapView';
import { vietnamBounds } from './lib/baseStyle';
import { filterPoints, flattenProvinces, provinceCounts, provinceValue, windowKeys } from './lib/mapData';

type Bbox = [number, number, number, number];

interface MapPanelProps {
  title: string | null;
  initialCountry: string | null;
  initialProvinceCode: string | null;
  initialFocus: Bbox | null;
}

const worldBounds: Bbox = [-170, -50, 175, 70];
const loadTime = Date.now();

export function MapPanel({ title, initialCountry, initialProvinceCode, initialFocus }: MapPanelProps) {
  const t = useTranslations('map');
  const common = useTranslations('common');
  const locale = useLocale();
  const { unit } = useSpeedUnit();
  const [country, setCountry] = useState<string | null>(initialCountry);
  const [mode, setMode] = useState<MapMode>('speed');
  const [metric, setMetric] = useState<MapMetric>('dl');
  const [windowKey, setWindowKey] = useState<WindowKey>('90');
  const [layer, setLayer] = useState<MapLayerMode>(initialProvinceCode ? 'provinces' : 'points');
  const [provinceCode, setProvinceCode] = useState<string | null>(initialProvinceCode);
  const [focus, setFocus] = useState<Bbox | null>(initialFocus);
  const [countryOpen, setCountryOpen] = useState(false);
  const [countryQuery, setCountryQuery] = useState('');
  const [query, setQuery] = useState('');
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const frameRef = useRef<HTMLElement>(null);
  const data = useMapData(searchEnabled);

  const name = (item: { nameVi: string; nameEn: string }) => (locale === 'vi' ? item.nameVi : item.nameEn);
  const speedUnit = unit === 'mbit' ? common('mbps') : common('mBps');
  const metricUnit = metric === 'rtt' ? common('ms') : speedUnit;
  const formatMetric = (value: number | null | undefined) => (metric === 'rtt' ? formatMs(value, locale) : formatSpeed(value, unit, locale));
  const windowDays = Number(windowKey);
  const metricName = metric === 'dl' ? t('metricDl') : metric === 'ul' ? t('metricUl') : t('metricRtt');
  const windowName = (key: WindowKey) => (key === '730' ? t('months24') : t('days', { count: Number(key) }));

  const points = useMemo(
    () => (data.points ? filterPoints(data.points, country, windowDays, loadTime) : null),
    [data.points, country, windowDays],
  );
  const density = mode === 'density';
  const provinces = useMemo(
    () => (data.provinces ? flattenProvinces(data.provinces, windowKey, metric) : null),
    [data.provinces, windowKey, metric],
  );

  const map = useMapView({
    mode,
    layer,
    metric,
    points,
    provinces,
    focus,
    sovereignty: { bienDong: t('bienDong'), hoangSa: t('hoangSa'), truongSa: t('truongSa'), vietnam: t('vietnam') },
    popupLabels: { dl: t('metricDl'), ul: t('metricUl'), rtt: t('metricRtt'), open: t('popupOpen'), speedUnit, ms: common('ms') },
    formatSpeed: (value) => formatSpeed(value, unit, locale),
    formatMs: (value) => formatMs(value, locale),
    resultHref: (shareId) => `/${locale}/result/${shareId}`,
    onSelectProvince: (code) => setProvinceCode(code),
  });

  const countryStats = data.countries.find((item) => item.iso2 === country) ?? null;
  const province = data.provinces?.features.find((feature) => feature.properties.code === provinceCode)?.properties ?? null;

  const pickCountry = (code: string | null) => {
    setCountry(code);
    setProvinceCode(null);
    setCountryOpen(false);
    setCountryQuery('');
    const stats = data.countries.find((item) => item.iso2 === code);
    setFocus(code === null ? worldBounds : stats?.bbox ?? (code === 'VN' ? vietnamBounds : worldBounds));
  };

  const worldOption = { code: '-', name: t('world'), count: common('devices', { count: data.countries.reduce((sum, item) => sum + item.nDevices, 0) }) };
  const countryOptions = [
    worldOption,
    ...data.countries
      .filter((item) => !countryQuery || normalizeText(`${item.nameVi} ${item.nameEn} ${item.iso2}`).includes(normalizeText(countryQuery)))
      .map((item) => ({ code: item.iso2, name: name(item), count: common('devices', { count: item.nDevices }) })),
  ];
  const currentCountry = countryStats
    ? { code: countryStats.iso2, name: name(countryStats), count: common('devices', { count: countryStats.nDevices }) }
    : country === 'VN'
      ? { code: 'VN', name: t('vietnam'), count: common('devices', { count: 0 }) }
      : worldOption;

  let summaryTitle = currentCountry.name;
  let quantiles: Quantiles | null = countryStats?.[metric] ?? null;
  if (province) {
    summaryTitle = name(province);
    quantiles = province.windows[windowKey]?.[metric] ?? null;
  }
  const summaryDevices = quantiles?.nDevices ?? (province ? province.windows[windowKey]?.nDevices : countryStats?.nDevices) ?? 0;
  const areaCounts = province ? provinceCounts(province, windowKey) : { devices: countryStats?.nDevices ?? 0, sessions: countryStats?.nSessions ?? 0 };
  const scaleMax = Math.max(1, quantiles?.p90 ?? 1) * 1.15;
  const position = (value: number) => (value / scaleMax) * 100;

  const searchResults = searchEntries(data.searchIndex, query).map((entry, index) => ({
    key: String(index),
    entry,
    label: name(entry),
    meta: entry.k === 'country' ? t('country') : entry.k === 'province' ? t('provinces') : (entry.iso2 ?? ''),
  }));

  const breaks = metricBreaks[metric];
  const provinceItems = density
    ? (data.provinces?.features ?? [])
        .map((feature) => ({ props: feature.properties, ...provinceCounts(feature.properties, windowKey) }))
        .filter((item) => item.devices > 0)
        .sort((a, b) => b.devices - a.devices || b.sessions - a.sessions)
        .map((item) => ({
          slug: item.props.slug,
          name: name(item.props),
          value: `${common('devices', { count: item.devices })} - ${common('sessions', { count: item.sessions })}`,
        }))
    : (data.provinces?.features ?? [])
        .map((feature) => ({ props: feature.properties, value: provinceValue(feature.properties, windowKey, metric) }))
        .filter((item): item is { props: typeof item.props; value: number } => item.value !== null)
        .sort((a, b) => (metric === 'rtt' ? a.value - b.value : b.value - a.value))
        .map((item) => ({ slug: item.props.slug, name: name(item.props), value: `${formatMetric(item.value)} ${metricUnit}` }));

  return (
    <>
      <MapView
        labels={{
          h1: t('h1'),
          cta: t('cta'),
          mapAria: t('mapAria'),
          zoomIn: t('zoomIn'),
          zoomOut: t('zoomOut'),
          fullscreen: t('fullscreen'),
          attribution: t('attribution'),
          layerAria: t('layerAria'),
          points: t('points'),
          provinces: t('provinces'),
          filters: t('filters'),
        }}
        title={title ?? t('h1')}
        frameRef={frameRef}
        mapRef={map.containerRef}
        countrySelector={
          <CountrySelector
            labels={{ country: t('country'), search: t('countrySearch'), note: t('countryNote') }}
            current={currentCountry}
            options={countryOptions}
            open={countryOpen}
            query={countryQuery}
            onToggle={() => setCountryOpen((previous) => !previous)}
            onQueryChange={setCountryQuery}
            onPick={(code) => pickCountry(code === worldOption.code ? null : code)}
          />
        }
        filtersOpen={filtersOpen}
        filtersText={`${density ? t('viewDensity') : metricName} - ${windowName(windowKey)}`}
        onToggleFilters={() => setFiltersOpen((previous) => !previous)}
        controls={
          <>
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 p-0 text-[14px] text-text3">{t('view')}</legend>
              <Segmented
                label={t('view')}
                value={mode}
                onChange={setMode}
                stretch
                size="sm"
                options={[
                  { value: 'speed', label: t('viewSpeed') },
                  { value: 'density', label: t('viewDensity') },
                ]}
              />
            </fieldset>
            {density ? null : (
              <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
                <legend className="mb-2 p-0 text-[14px] text-text3">{t('metric')}</legend>
                <Segmented
                  label={t('metric')}
                  value={metric}
                  onChange={setMetric}
                  stretch
                  size="sm"
                  options={[
                    { value: 'dl', label: t('metricDl') },
                    { value: 'ul', label: t('metricUl') },
                    { value: 'rtt', label: t('metricRtt') },
                  ]}
                />
              </fieldset>
            )}
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 p-0 text-[14px] text-text3">{t('period')}</legend>
              <Segmented
                label={t('period')}
                value={windowKey}
                onChange={setWindowKey}
                stretch
                size="sm"
                options={windowKeys.map((key) => ({ value: key, label: windowName(key) }))}
              />
            </fieldset>
          </>
        }
        summary={
          density ? (
            <AreaSummary
              title={summaryTitle}
              countText={common('devices', { count: areaCounts.devices })}
              medianLabel={t('sessionsLabel')}
              medianValue={formatNumber(areaCounts.sessions, locale, 0)}
              unit=""
              emptyText={areaCounts.devices > 0 ? null : common('notEnoughData')}
              distribution={null}
            />
          ) : (
            <AreaSummary
              title={summaryTitle}
              countText={common('devices', { count: summaryDevices })}
              medianLabel={`${t('median')} - ${metricName}`}
              medianValue={formatMetric(quantiles?.p50)}
              unit={metricUnit}
              emptyText={quantiles ? null : common('notEnoughData')}
              distribution={
                quantiles
                  ? {
                      p10: formatMetric(quantiles.p10),
                      p50: formatMetric(quantiles.p50),
                      p90: formatMetric(quantiles.p90),
                      positions: [position(quantiles.p10), position(quantiles.p50), position(quantiles.p90)],
                    }
                  : null
              }
            />
          )
        }
        search={
          <SearchBox
            label={t('search')}
            noResults={t('noResults')}
            value={query}
            results={searchResults}
            onChange={setQuery}
            onFocus={() => setSearchEnabled(true)}
            onPick={(key) => {
              const picked = searchResults.find((result) => result.key === key)?.entry;
              if (!picked) return;
              setQuery('');
              if (picked.k === 'country' && picked.iso2) {
                pickCountry(picked.iso2);
                return;
              }
              if (picked.k === 'province' && data.provinces) {
                const match = data.provinces.features.find((feature) => feature.properties.slug === picked.slug);
                if (match) setProvinceCode(match.properties.code);
              }
              if (picked.bbox) setFocus(picked.bbox);
              else map.flyTo(picked.lon, picked.lat, 11);
            }}
          />
        }
        updatedText={data.meta ? t('updated', { time: formatDateTime(data.meta.computedAt, locale) }) : t('updatedNever')}
        legend={
          density ? (
            <MapLegend title={t('heatTitle')} colors={scaleColors} low={t('heatLow')} high={t('heatHigh')} gradient note={t('heatNote')} />
          ) : (
            <MapLegend
              title={`${metricName} - ${metricUnit}`}
              colors={scaleColors}
              low={formatMetric(breaks[0])}
              high={formatMetric(breaks[breaks.length - 1])}
            />
          )
        }
        layerToggle={!density}
        layer={layer}
        onLayerChange={setLayer}
        onZoomIn={map.zoomIn}
        onZoomOut={map.zoomOut}
        onFullscreen={() => map.toggleFullscreen(frameRef.current)}
      />
      <section className={`${pageContainer} pt-12`}>
        <ProvinceList title={t('provH')} emptyText={t('provEmpty')} items={provinceItems} />
      </section>
    </>
  );
}
