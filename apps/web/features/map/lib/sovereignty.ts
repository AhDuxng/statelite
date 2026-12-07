import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import { sovereigntyLabels, type SovereigntyText } from './baseStyle';

type MarkerClass = typeof import('maplibre-gl').Marker;

export function addSovereigntyLabels(map: MapLibreMap, MarkerCtor: MarkerClass, labels: SovereigntyText): Marker[] {
  return sovereigntyLabels.map((label) => {
    const element = document.createElement('div');
    element.textContent = labels[label.key];
    element.style.font = '500 12px Roboto, system-ui, sans-serif';
    element.style.color = '#3E4E54';
    element.style.background = 'rgba(255,255,255,0.85)';
    element.style.padding = '2px 6px';
    element.style.borderRadius = '4px';
    element.style.whiteSpace = 'nowrap';
    element.style.pointerEvents = 'none';
    return new MarkerCtor({ element }).setLngLat([label.lon, label.lat]).addTo(map);
  });
}
