'use client';

import { useEffect, useRef, useState } from 'react';
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap, Popup } from 'maplibre-gl';
import type { MapMetric } from '@/lib/mapScale';
import { heatmapColor, stepExpression } from '@/lib/mapScale';
import type { PointCollection } from '@/lib/snapshot';
import { baseStyle, vietnamBounds } from '../lib/baseStyle';
import { addSovereigntyLayers, type SovereigntyText } from '../lib/sovereignty';
import { loadMapLibre } from '../lib/loadMapLibre';

export type MapLayerMode = 'points' | 'provinces';
export type MapMode = 'speed' | 'density';
type Bbox = [number, number, number, number];

export interface PopupLabels {
  dl: string;
  ul: string;
  rtt: string;
  open: string;
  speedUnit: string;
  ms: string;
}

interface MapViewOptions {
  mode: MapMode;
  layer: MapLayerMode;
  metric: MapMetric;
  points: PointCollection | null;
  provinces: GeoJSON.FeatureCollection | null;
  focus: Bbox | null;
  sovereignty: SovereigntyText;
  popupLabels: PopupLabels;
  formatSpeed: (value: number | null) => string;
  formatMs: (value: number | null) => string;
  resultHref: (shareId: string) => string;
  onSelectProvince: (code: string) => void;
}

const emptyCollection: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const noData = '#D5DFE2';

function metricColor(metric: MapMetric, property: string): ExpressionSpecification {
  return [
    'case',
    ['<', ['coalesce', ['get', property], -1], 0],
    noData,
    stepExpression(metric, ['get', property]),
  ] as unknown as ExpressionSpecification;
}

function popupContent(properties: Record<string, unknown>, options: MapViewOptions): HTMLElement {
  const root = document.createElement('div');
  root.style.font = '14px Roboto, system-ui, sans-serif';
  root.style.display = 'grid';
  root.style.gap = '4px';
  const row = (label: string, value: string) => {
    const line = document.createElement('div');
    line.style.display = 'flex';
    line.style.justifyContent = 'space-between';
    line.style.gap = '16px';
    const left = document.createElement('span');
    left.textContent = label;
    left.style.color = '#56666C';
    const right = document.createElement('span');
    right.textContent = value;
    right.style.color = '#1F7F88';
    line.append(left, right);
    root.append(line);
  };
  const number = (key: string) => (typeof properties[key] === 'number' ? (properties[key] as number) : null);
  const labels = options.popupLabels;
  row(labels.dl, `${options.formatSpeed(number('dl'))} ${labels.speedUnit}`);
  row(labels.ul, `${options.formatSpeed(number('ul'))} ${labels.speedUnit}`);
  row(labels.rtt, `${options.formatMs(number('rtt'))} ${labels.ms}`);
  if (typeof properties.s === 'string') {
    const link = document.createElement('a');
    link.href = options.resultHref(properties.s);
    link.textContent = labels.open;
    link.style.color = '#1F7F88';
    link.style.marginTop = '4px';
    root.append(link);
  }
  return root;
}

export function useMapView(options: MapViewOptions) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const popupRef = useRef<Popup | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    void loadMapLibre().then((module) => {
      if (cancelled) return;
      const initial = optionsRef.current;
      const bounds = initial.focus ?? vietnamBounds;
      const map = new module.Map({
        container,
        style: baseStyle(),
        bounds: [
          [bounds[0], bounds[1]],
          [bounds[2], bounds[3]],
        ],
        fitBoundsOptions: { padding: 24 },
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
      });
      map.touchZoomRotate.disableRotation();
      mapRef.current = map;
      popupRef.current = new module.Popup({ closeButton: true, maxWidth: '240px' });
      map.on('load', () => {
        map.addSource('provinces', { type: 'geojson', data: emptyCollection });
        map.addSource('points', { type: 'geojson', data: emptyCollection, cluster: true, clusterRadius: 40, clusterMaxZoom: 11 });
        map.addSource('heat', { type: 'geojson', data: emptyCollection });
        const firstLabel = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id;
        map.addLayer({ id: 'provinces-fill', type: 'fill', source: 'provinces', paint: { 'fill-color': noData, 'fill-opacity': 0.75 } }, firstLabel);
        map.addLayer({ id: 'provinces-line', type: 'line', source: 'provinces', paint: { 'line-color': '#FFFFFF', 'line-width': 1 } }, firstLabel);
        map.addLayer(
          {
            id: 'heat',
            type: 'heatmap',
            source: 'heat',
            layout: { visibility: 'none' },
            paint: {
              'heatmap-weight': 1,
              'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 0.25, 9, 0.6, 13, 1],
              'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 0, 3, 5, 9, 9, 16, 13, 22],
              'heatmap-color': heatmapColor() as ExpressionSpecification,
              'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.85, 15, 0],
            },
          },
          firstLabel,
        );
        map.addLayer({
          id: 'heat-points',
          type: 'circle',
          source: 'heat',
          minzoom: 12,
          layout: { visibility: 'none' },
          paint: {
            'circle-color': '#1F7F88',
            'circle-radius': 4,
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 1,
            'circle-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0, 13.5, 1],
            'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0, 13.5, 1],
          },
        });
        map.addLayer({
          id: 'clusters',
          type: 'circle',
          source: 'points',
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': '#39ACB6',
            'circle-opacity': 0.75,
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 2,
            'circle-radius': ['step', ['get', 'point_count'], 12, 10, 16, 100, 22, 1000, 28],
          },
        });
        map.addLayer({
          id: 'points',
          type: 'circle',
          source: 'points',
          filter: ['!', ['has', 'point_count']],
          paint: { 'circle-color': noData, 'circle-radius': 6, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 1.5 },
        });
        addSovereigntyLayers(map, optionsRef.current.sovereignty);
        map.on('click', 'clusters', (event) => {
          const feature = event.features?.[0];
          const clusterId = feature?.properties?.cluster_id as number | undefined;
          const source = map.getSource<GeoJSONSource>('points');
          if (clusterId === undefined || !source || feature?.geometry.type !== 'Point') return;
          const center = feature.geometry.coordinates as [number, number];
          void source.getClusterExpansionZoom(clusterId).then((zoom) => map.easeTo({ center, zoom }));
        });
        for (const layer of ['points', 'heat-points']) {
          map.on('click', layer, (event) => {
            const feature = event.features?.[0];
            if (!feature || feature.geometry.type !== 'Point') return;
            popupRef.current
              ?.setLngLat(feature.geometry.coordinates as [number, number])
              .setDOMContent(popupContent(feature.properties ?? {}, optionsRef.current))
              .addTo(map);
          });
        }
        map.on('click', 'provinces-fill', (event) => {
          const code = event.features?.[0]?.properties?.code;
          if (typeof code === 'string') optionsRef.current.onSelectProvince(code);
        });
        for (const layer of ['clusters', 'points', 'heat-points', 'provinces-fill']) {
          map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
          map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
        }
        setLoaded(true);
      });
    });
    return () => {
      cancelled = true;
      popupRef.current?.remove();
      mapRef.current?.remove();
      mapRef.current = null;
      setLoaded(false);
    };
  }, []);

  const { points, provinces, mode, metric, layer, focus } = options;

  useEffect(() => {
    if (!loaded) return;
    for (const source of ['points', 'heat']) mapRef.current?.getSource<GeoJSONSource>(source)?.setData(points ?? emptyCollection);
  }, [loaded, points]);

  useEffect(() => {
    if (!loaded) return;
    mapRef.current?.getSource<GeoJSONSource>('provinces')?.setData(provinces ?? emptyCollection);
  }, [loaded, provinces]);

  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    map.setPaintProperty('points', 'circle-color', metricColor(metric, metric));
    map.setPaintProperty('provinces-fill', 'fill-color', metricColor(metric, 'value'));
  }, [loaded, metric]);

  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    const density = mode === 'density';
    const showPoints = !density && layer === 'points' ? 'visible' : 'none';
    map.setLayoutProperty('points', 'visibility', showPoints);
    map.setLayoutProperty('clusters', 'visibility', showPoints);
    for (const id of ['heat', 'heat-points']) map.setLayoutProperty(id, 'visibility', density ? 'visible' : 'none');
    map.setPaintProperty('provinces-fill', 'fill-opacity', !density && layer === 'provinces' ? 0.85 : 0);
    popupRef.current?.remove();
  }, [loaded, layer, mode]);

  const focusKey = focus ? focus.join(',') : '';
  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map || !focusKey) return;
    const [west, south, east, north] = focusKey.split(',').map(Number) as Bbox;
    map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: 32, maxZoom: 12 },
    );
  }, [loaded, focusKey]);

  return {
    containerRef,
    zoomIn: () => mapRef.current?.zoomIn(),
    zoomOut: () => mapRef.current?.zoomOut(),
    flyTo: (lon: number, lat: number, zoom: number) => mapRef.current?.flyTo({ center: [lon, lat], zoom }),
    toggleFullscreen: (element: HTMLElement | null) => {
      if (!element) return;
      if (document.fullscreenElement) void document.exitFullscreen();
      else void element.requestFullscreen?.();
    },
  };
}
