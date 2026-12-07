'use client';

import { useEffect, useRef } from 'react';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import { baseStyle, vietnamBounds, type SovereigntyText } from '../lib/baseStyle';
import { addSovereigntyLabels } from '../lib/sovereignty';
import { loadMapLibre } from '../lib/loadMapLibre';

export interface MapMarker {
  id: string;
  lat: number;
  lon: number;
  label: string;
  active: boolean;
}

export function useMarkerMap(active: boolean, markers: MapMarker[], sovereignty: SovereigntyText) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerCtorRef = useRef<typeof import('maplibre-gl').Marker | null>(null);
  const placedRef = useRef<Marker[]>([]);
  const sovereigntyRef = useRef(sovereignty);
  const markersKey = JSON.stringify(markers);

  useEffect(() => {
    const container = containerRef.current;
    if (!active || !container) return;
    let cancelled = false;
    void loadMapLibre().then((module) => {
      if (cancelled) return;
      const map = new module.Map({
        container,
        style: baseStyle(),
        bounds: [
          [vietnamBounds[0], vietnamBounds[1]],
          [vietnamBounds[2] + 25, vietnamBounds[3] + 14],
        ],
        attributionControl: false,
      });
      mapRef.current = map;
      markerCtorRef.current = module.Marker;
      map.on('load', () => addSovereigntyLabels(map, module.Marker, sovereigntyRef.current));
    });
    return () => {
      cancelled = true;
      placedRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [active]);

  useEffect(() => {
    const parsed = JSON.parse(markersKey) as MapMarker[];
    let frame = 0;
    function place() {
      const map = mapRef.current;
      const MarkerCtor = markerCtorRef.current;
      if (!map || !MarkerCtor) {
        frame = requestAnimationFrame(place);
        return;
      }
      placedRef.current.forEach((marker) => marker.remove());
      placedRef.current = parsed.map((item) => {
        const element = document.createElement('div');
        element.title = item.label;
        element.style.width = item.active ? '18px' : '12px';
        element.style.height = item.active ? '18px' : '12px';
        element.style.borderRadius = '50%';
        element.style.background = item.active ? '#155E65' : '#39ACB6';
        element.style.border = '2px solid #FFFFFF';
        return new MarkerCtor({ element }).setLngLat([item.lon, item.lat]).addTo(map);
      });
    }
    if (active) place();
    return () => cancelAnimationFrame(frame);
  }, [active, markersKey]);

  return containerRef;
}
