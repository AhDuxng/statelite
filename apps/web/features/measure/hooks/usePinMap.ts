'use client';

import { useEffect, useRef, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { baseStyle, vietnamCenter, type SovereigntyText } from '@/features/map/lib/baseStyle';
import { addSovereigntyLabels } from '@/features/map/lib/sovereignty';
import { loadMapLibre } from '@/features/map/lib/loadMapLibre';

export function usePinMap(initial: { lat: number; lon: number } | null, labels: SovereigntyText) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [center, setCenter] = useState<{ lat: number; lon: number }>(initial ?? { lat: vietnamCenter[1], lon: vietnamCenter[0] });
  const [zoom, setZoom] = useState(initial ? 13 : 5);
  const initialRef = useRef(initial);
  const labelsRef = useRef(labels);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    void loadMapLibre().then((module) => {
      if (cancelled) return;
      const start = initialRef.current;
      const map = new module.Map({
        container,
        style: baseStyle(),
        center: start ? [start.lon, start.lat] : vietnamCenter,
        zoom: start ? 13 : 5,
        attributionControl: false,
      });
      mapRef.current = map;
      map.on('load', () => addSovereigntyLabels(map, module.Marker, labelsRef.current));
      map.on('move', () => {
        const next = map.getCenter();
        setCenter({ lat: next.lat, lon: next.lng });
        setZoom(map.getZoom());
      });
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  const flyTo = (lat: number, lon: number) => mapRef.current?.flyTo({ center: [lon, lat], zoom: 15 });

  return { containerRef, center, zoom, flyTo };
}
