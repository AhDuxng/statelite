import type { ReactNode, RefObject } from 'react';
import { Link } from '@/i18n/navigation';
import { ChevronIcon, FullscreenIcon } from '@/components/ui/icons';
import { primaryButton } from '@/components/ui/buttonStyles';

export interface MapViewLabels {
  h1: string;
  cta: string;
  mapAria: string;
  zoomIn: string;
  zoomOut: string;
  fullscreen: string;
  attribution: string;
  layerAria: string;
  points: string;
  provinces: string;
  filters: string;
}

interface MapViewProps {
  labels: MapViewLabels;
  title: string;
  frameRef: RefObject<HTMLElement | null>;
  mapRef: RefObject<HTMLDivElement | null>;
  countrySelector: ReactNode;
  controls: ReactNode;
  filtersOpen: boolean;
  filtersText: string;
  onToggleFilters: () => void;
  summary: ReactNode;
  search: ReactNode;
  updatedText: string;
  legend: ReactNode;
  layerToggle: boolean;
  layer: 'points' | 'provinces';
  onLayerChange: (layer: 'points' | 'provinces') => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFullscreen: () => void;
}

const mapButton = 'flex h-10 w-10 items-center justify-center border-0 bg-white text-[20px] text-primary-text hover:bg-select hover:text-deep active:bg-scale-1';

export function MapView(props: MapViewProps) {
  const { labels } = props;
  return (
    <div className="flex flex-col lg:h-[calc(100dvh-72px)] lg:min-h-[600px] lg:flex-row">
      <aside className="contents lg:flex lg:w-[360px] lg:shrink-0 lg:flex-col lg:gap-6 lg:overflow-y-auto lg:border-r lg:border-line lg:px-8 lg:py-6">
        <div className="flex flex-col gap-4 px-4 pb-4 pt-6 md:px-8 lg:gap-6 lg:p-0">
          <h1 className="title-display m-0 text-[30px]">{props.title}</h1>
          {props.countrySelector}
          <button
            type="button"
            onClick={props.onToggleFilters}
            aria-expanded={props.filtersOpen}
            aria-controls="map-filters"
            className="flex h-11 items-center gap-3 rounded-lg border border-line-strong bg-white px-3 text-left text-[15px] hover:border-primary hover:bg-panel lg:hidden"
          >
            <span className="text-text3">{labels.filters}</span>
            <span className="min-w-0 flex-1 truncate text-ink">{props.filtersText}</span>
            <span className={`transition-transform duration-200 ${props.filtersOpen ? 'rotate-180' : ''}`}>
              <ChevronIcon />
            </span>
          </button>
          <div id="map-filters" className={`flex-col gap-4 lg:flex lg:gap-6 ${props.filtersOpen ? 'flex' : 'hidden'}`}>
            {props.controls}
          </div>
        </div>
        <div className="order-2 flex flex-col gap-4 px-4 pt-6 md:px-8 lg:order-none lg:flex-1 lg:gap-6 lg:p-0">
          {props.summary}
          <Link href="/" className={`${primaryButton} lg:mt-auto`}>
            {labels.cta}
          </Link>
        </div>
      </aside>
      <section ref={props.frameRef} aria-label={labels.mapAria} className="relative order-1 h-[70dvh] min-h-[420px] flex-none bg-sea lg:order-none lg:h-auto lg:flex-1">
        <div className="absolute inset-0">
          <div ref={props.mapRef} className="h-full w-full" />
        </div>
        <div className="absolute left-3 right-3 top-3 flex flex-wrap items-start gap-3 md:right-auto">
          {props.search}
          <span className="rounded-lg bg-white/90 px-3 py-2 text-[13px] text-text3 shadow-sm">{props.updatedText}</span>
        </div>
        <div className="absolute right-3 top-3 hidden flex-col gap-2 md:flex">
          <div className="flex flex-col overflow-hidden rounded-lg border border-line shadow-sm">
            <button type="button" aria-label={labels.zoomIn} title={labels.zoomIn} onClick={props.onZoomIn} className={mapButton}>
              +
            </button>
            <button type="button" aria-label={labels.zoomOut} title={labels.zoomOut} onClick={props.onZoomOut} className={`${mapButton} border-t border-line`}>
              -
            </button>
          </div>
          <button
            type="button"
            aria-label={labels.fullscreen}
            title={labels.fullscreen}
            onClick={props.onFullscreen}
            className={`${mapButton} rounded-lg border border-line shadow-sm`}
          >
            <FullscreenIcon />
          </button>
        </div>
        <div className="absolute bottom-14 left-3 md:bottom-10">{props.legend}</div>
        {props.layerToggle ? (
          <div role="group" aria-label={labels.layerAria} className="absolute bottom-[152px] right-3 flex overflow-hidden rounded-lg border border-primary shadow-sm md:bottom-10">
            {(['points', 'provinces'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={props.layer === value}
                onClick={() => props.onLayerChange(value)}
                className={`h-10 border-0 px-4 text-[14px] ${props.layer === value ? 'bg-primary font-medium text-ink' : 'bg-white text-text2 hover:bg-select hover:text-deep'}`}
              >
                {value === 'points' ? labels.points : labels.provinces}
              </button>
            ))}
          </div>
        ) : null}
        <span className="absolute bottom-2 right-3 rounded bg-white/80 px-2 py-0.5 text-[11px] text-text3">{labels.attribution}</span>
      </section>
    </div>
  );
}
