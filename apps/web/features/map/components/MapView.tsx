import type { ReactNode, RefObject } from 'react';
import { Link } from '@/i18n/navigation';
import { FullscreenIcon } from '@/components/ui/icons';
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
}

interface MapViewProps {
  labels: MapViewLabels;
  title: string;
  frameRef: RefObject<HTMLElement | null>;
  mapRef: RefObject<HTMLDivElement | null>;
  countrySelector: ReactNode;
  controls: ReactNode;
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
      <aside className="flex flex-col gap-6 border-b border-line px-4 py-6 md:px-8 lg:w-[360px] lg:shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <h1 className="title-display m-0 text-[30px]">{props.title}</h1>
        {props.countrySelector}
        {props.controls}
        {props.summary}
        <Link href="/" className={`${primaryButton} mt-auto`}>
          {labels.cta}
        </Link>
      </aside>
      <section ref={props.frameRef} aria-label={labels.mapAria} className="relative h-[70dvh] min-h-[420px] flex-none bg-sea lg:h-auto lg:flex-1">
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
              −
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
