import type { ReactNode } from 'react';
import { CheckIcon, PinIcon } from '@/components/ui/icons';
import { outlineButton, pageContainer } from '@/components/ui/buttonStyles';

export interface MeasureViewLabels {
  h1: string;
  lead: string;
  network: string;
  netInfo: string;
  verified: string;
  server: string;
  change: string;
  mode: string;
  location: string;
  setLocation: string;
  heroAlt: string;
}

interface MeasureViewProps {
  labels: MeasureViewLabels;
  networkText: string;
  networkVerified: boolean;
  serverText: string;
  serverMeta: string;
  locationText: string;
  modeSelector: ReactNode;
  busy: boolean;
  running: boolean;
  panel: ReactNode;
  onOpenConnection: () => void;
  onOpenServerPicker: () => void;
  onSetLocation: () => void;
}

const rowClass =
  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-b border-line py-3.5 sm:min-h-[69px] sm:grid-cols-[132px_minmax(0,1fr)_auto]';
const labelClass = 'col-span-2 text-[14px] text-text3 sm:col-span-1';
const smallOutline = `${outlineButton} h-10 px-3.5`;

export function MeasureView(props: MeasureViewProps) {
  const { labels } = props;
  return (
    <main className={`${pageContainer} flex flex-col gap-6 py-8 md:py-[72px] lg:flex-row lg:items-stretch lg:gap-16`}>
      <section className="contents min-w-0 animate-fade-up flex-col gap-8 lg:flex lg:flex-[1_1_440px]">
        <h1 className="title-display order-1 m-0 max-w-[16ch] text-[28px] md:text-[42px] lg:order-none">{labels.h1}</h1>
        <p className="order-2 m-0 max-w-[46ch] text-[17px] text-text2 md:text-[18px] lg:order-none">{labels.lead}</p>
        <dl className="order-4 m-0 border-t border-line lg:order-none">
          <div className={rowClass}>
            <dt className={labelClass}>{labels.network}</dt>
            <dd className="m-0 min-w-0 text-primary-text">{props.networkText}</dd>
            <dd className="m-0 flex items-center gap-2.5 text-primary-text">
              {props.networkVerified ? (
                <span role="img" aria-label={labels.verified}>
                  <CheckIcon />
                </span>
              ) : null}
              <button
                type="button"
                onClick={props.onOpenConnection}
                className="border-0 bg-transparent p-0 text-[14px] text-primary-text underline decoration-transparent underline-offset-4 hover:text-deep hover:decoration-current"
              >
                {labels.netInfo}
              </button>
            </dd>
          </div>
          <div className={rowClass}>
            <dt className={labelClass}>{labels.server}</dt>
            <dd className="m-0 min-w-0 text-primary-text">
              {props.serverText} <span className="text-text3">{props.serverMeta}</span>
            </dd>
            <dd className="m-0">
              <button type="button" onClick={props.onOpenServerPicker} disabled={props.busy} className={smallOutline}>
                {labels.change}
              </button>
            </dd>
          </div>
          <div className={rowClass}>
            <dt className={labelClass}>{labels.mode}</dt>
            <dd className="col-span-2 m-0 min-w-0">{props.modeSelector}</dd>
          </div>
          <div className={rowClass}>
            <dt className={labelClass}>{labels.location}</dt>
            <dd className="m-0 min-w-0 text-text2">{props.locationText}</dd>
            <dd className="m-0">
              <button type="button" onClick={props.onSetLocation} disabled={props.busy} className={smallOutline}>
                <PinIcon />
                {labels.setLocation}
              </button>
            </dd>
          </div>
        </dl>
        <img
          src="/illustrations/hero-dish.jpg"
          alt={labels.heroAlt}
          width={1400}
          height={1007}
          className="order-5 hidden aspect-[16/7] h-auto w-full rounded-2xl bg-[#eaf6f7] object-cover object-[center_62%] sm:block lg:order-none"
        />
      </section>
      <section
        aria-live="polite"
        className={`relative order-3 flex min-h-[460px] min-w-0 flex-col overflow-hidden rounded-2xl border border-line px-4 py-6 transition-colors duration-300 sm:px-9 sm:py-8 lg:order-none lg:min-h-[600px] lg:flex-[1_1_560px] ${
          props.running ? 'bg-panel' : 'bg-white'
        }`}
      >
        {props.panel}
      </section>
    </main>
  );
}
